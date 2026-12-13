import assert from "node:assert/strict";
import test from "node:test";
import ExcelJS from "exceljs";
import { readBook, writeBook } from "./book.ts";
import { colorName, moveIn, openGrid, shiftMerge, parseTsv, rangeOf, rangeRef, sumCount, toTsv } from "./grid.ts";
import { Tracker } from "./save.ts";

const tick = (ms: number) => new Promise((r) => setTimeout(r, ms));

void test("T-19 save tracker: autosave, coalescing, manual save, failure, close", async () => {
	const states: string[] = [];
	let writes = 0;
	let auto = true;
	let fail = false;
	const timers = { setTimeout, clearTimeout } as unknown as Pick<Window, "setTimeout" | "clearTimeout">;
	const t = new Tracker({ timers, delay: 20, autosave: () => auto, write: async () => { writes++; if (fail) throw new Error("disk"); }, onState: (s) => states.push(s) });
	t.changed(); t.changed(); t.changed();
	assert.equal(t.dirty, true);
	await tick(60);
	assert.equal(writes, 1, "three changes inside the delay coalesce into one write");
	assert.equal(t.dirty, false);
	assert.deepEqual(states.slice(-2), ["busy", "saved"]);

	auto = false;
	t.changed();
	await tick(60);
	assert.equal(writes, 1, "autosave off: nothing written until save()");
	await t.save();
	assert.equal(writes, 2);
	await t.save();
	assert.equal(writes, 2, "save() with nothing changed writes nothing");

	fail = true;
	t.changed();
	await t.save();
	assert.equal(t.dirty, true, "a failed write keeps the changes dirty");
	assert.equal(states.at(-1), "error");

	fail = false;
	assert.equal(t.close(), "dropped", "close with autosave off and unsaved changes reports dropped");
	auto = true;
	t.changed();
	assert.equal(t.close(), "saved");
	await tick(10);
	assert.equal(writes, 4, "close with autosave on writes at once");
	assert.equal(t.close(), "clean");
});

void test("T-20 ranges, movement and TSV", () => {
	assert.deepEqual(rangeOf([3, 2], [1, 1]), { r0: 1, c0: 1, r1: 3, c1: 2 });
	assert.equal(rangeRef(rangeOf([1, 1], [3, 2])), "B2:C4");
	assert.equal(rangeRef(rangeOf([0, 0], [0, 0])), "A1");
	assert.deepEqual(moveIn([0, 0], -1, -1, 10, 5), [0, 0], "moves clamp at the top left");
	assert.deepEqual(moveIn([9, 4], 1, 1, 10, 5), [10, 5], "moves past the end grow by one so new rows can be typed");
	assert.deepEqual(moveIn([2, 2], 1, 0, 10, 5), [3, 2]);
	const rows = [["a", "b\tc"], ["", 'say "hi"\nthere']];
	const tsv = toTsv(rows);
	assert.equal(tsv, 'a\t"b\tc"\n\t"say ""hi""\nthere"');
	assert.deepEqual(parseTsv(tsv), rows);
	assert.deepEqual(parseTsv("1\t2\r\n3\t4\r\n"), [["1", "2"], ["3", "4"]], "CRLF and a trailing newline");
});

async function styledXlsx(): Promise<Uint8Array> {
	const wb = new ExcelJS.Workbook();
	const ws = wb.addWorksheet("Data");
	ws.getCell("A1").value = "name";
	ws.getCell("B1").value = 10;
	ws.getCell("B2").value = 5;
	ws.getCell("B3").value = { formula: "B1+B2", result: 15 };
	ws.getCell("A1").style = { font: { bold: true, color: { argb: "FF336699" } }, fill: { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFEEB3" } } };
	ws.getColumn(1).width = 30;
	ws.getCell("D5").value = "merged";
	ws.mergeCells("D5:E6");
	return new Uint8Array(await wb.xlsx.writeBuffer());
}

void test("T-21 xlsx grid keeps formulas, widths, merges and styles; edits values and formats", async () => {
	const g = await openGrid(await styledXlsx(), "xlsx");
	assert.equal(g.styled, true);
	assert.deepEqual(g.names(), ["Data"]);
	assert.equal(g.view(0, 0, 0).text, "name");
	assert.deepEqual(g.view(0, 0, 0).style, { bold: true, italic: false, color: "#336699", fill: "#ffeeb3" });
	assert.equal(g.view(0, 2, 1).text, "15", "a formula shows its last result");
	assert.equal(g.view(0, 2, 1).input, "=B1+B2", "and edits as its formula");
	assert.equal(g.view(0, 1, 1).number, true);

	g.set(0, 1, 0, "42");
	g.set(0, 1, 2, "=B1*2");
	g.format(0, rangeOf([1, 0], [1, 1]), { fill: "#a6c8e2", italic: true });
	assert.deepEqual(g.view(0, 1, 1).style, { bold: false, italic: true, color: undefined, fill: "#a6c8e2" });
	assert.equal(g.view(0, 0, 0).style?.fill, "#ffeeb3", "formatting one range leaves shared styles elsewhere alone");
	g.insertRow(0, 0);
	assert.equal(g.view(0, 1, 0).text, "name", "inserting a row above moves the data down");
	assert.equal(g.view(0, 5, 3).text, "merged", "and the merged cell with it");
	g.deleteRows(0, 0, 1);
	g.insertCol(0, 3);
	assert.equal(g.view(0, 4, 4).text, "merged");
	g.deleteCols(0, 3, 1);

	const back = await openGrid(await g.write(), "xlsx");
	assert.equal(back.view(0, 1, 0).text, "42");
	assert.equal(back.value(0, 1, 0), 42);
	assert.equal(back.view(0, 1, 2).input, "=B1*2");
	assert.equal(back.view(0, 2, 1).input, "=B1+B2");
	assert.equal(back.view(0, 1, 1).style?.fill, "#a6c8e2");
	assert.equal(back.view(0, 0, 0).style?.color, "#336699");

	const wb = new ExcelJS.Workbook();
	await wb.xlsx.load((await g.write()).slice().buffer);
	const ws = wb.worksheets[0];
	assert.equal(ws.getColumn(1).width, 30, "column width kept");
	assert.ok(ws.getCell("E6").isMerged, "merge kept");

	assert.equal(shiftMerge("D5:E6", "col", 0, 1, 0), "C5:D6", "deleting a column to the left moves a merge left");
	assert.equal(shiftMerge("D5:E8", "row", 5, 0, 1), "D5:E9", "inserting inside a merge grows it");
	assert.equal(shiftMerge("D5:E6", "row", 4, 1, 0), null, "deleting a row of a merge drops the merge");
	assert.equal(shiftMerge("D5:E6", "row", 10, 0, 1), "D5:E6", "changes below a merge leave it");

	g.format(0, rangeOf([1, 1], [1, 1]), { fill: "" });
	assert.equal(g.view(0, 1, 1).style?.fill, undefined, "an empty fill removes the fill and keeps the rest");
	assert.equal(g.view(0, 1, 1).style?.italic, true);
	g.format(0, rangeOf([0, 0], [0, 0]), { color: "" });
	assert.equal(g.view(0, 0, 0).style?.color, undefined, "an empty color goes back to automatic");

	g.format(0, rangeOf([0, 0], [0, 0]), null);
	assert.deepEqual(g.view(0, 0, 0).style, undefined, "clear formatting removes font and fill");
	assert.equal(g.addSheet(), 1);
	assert.deepEqual(g.names(), ["Data", "Sheet2"]);
});

void test("T-22 grid undo and redo snapshots", async () => {
	const g = await openGrid(await styledXlsx(), "xlsx");
	const before = g.snapshot(0);
	g.set(0, 0, 0, "changed");
	g.format(0, rangeOf([0, 0], [0, 0]), { fill: "#000000" });
	const after = g.snapshot(0);
	g.restore(0, before);
	assert.equal(g.view(0, 0, 0).text, "name");
	assert.equal(g.view(0, 0, 0).style?.fill, "#ffeeb3");
	g.restore(0, after);
	assert.equal(g.view(0, 0, 0).text, "changed");
	g.restore(0, before);
	assert.equal(g.view(0, 0, 0).text, "name", "a snapshot can be restored more than once");
});

void test("T-23 values grid for xls, ods and xlsm", async () => {
	for (const ext of ["xls", "ods", "xlsm"]) {
		const g = await openGrid(writeBook([{ name: "S", data: [["a", 1], [true, null]] }], ext), ext);
		assert.equal(g.styled, false, ext);
		assert.equal(g.view(0, 0, 1).number, true);
		g.set(0, 2, 3, "x");
		g.insertRow(0, 1);
		g.deleteCols(0, 0, 1);
		const snap = g.snapshot(0);
		g.set(0, 0, 0, "gone");
		g.restore(0, snap);
		assert.equal(g.view(0, 0, 0).text, "1");
		assert.throws(() => g.format(0, rangeOf([0, 0], [0, 0]), { bold: true }), /xlsx/);
		const back = readBook(await g.write());
		assert.equal(back[0].data[0][0], 1, ext);
		assert.equal(back[0].data[3][2], "x", ext);
	}
});

void test("T-24 sum and count over the numbers in a selection; color names", () => {
	assert.deepEqual(sumCount([1, "a", 2.5, null, true]), { sum: 3.5, count: 4, numbers: 2 });
	assert.deepEqual(sumCount([null, ""]), { sum: 0, count: 0, numbers: 0 });
	assert.deepEqual(["#a6c8e2", "#f5a89a", "#ffeeb3", "#b4d7cd", "#9fa0ff", "#f8bed7", "#7a7a7a", "#cb7087"].map(colorName),
		["Light blue", "Light red", "Light yellow", "Light teal", "Light purple", "Light pink", "Gray", "Red"], "palette colors get a name for their label");
});
