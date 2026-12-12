import assert from "node:assert/strict";
import test from "node:test";
import { PDFDocument } from "pdf-lib";
import { coerce, columnName, readBook, writeBook } from "./book.ts";
import { addBlank, addText, blankPdf, isSigned, duplicatePage, insertPdf, movePage, pageCount, removePage, rotatePage } from "./pdfops.ts";

void test("T-14 PDF pages: add, duplicate, move, rotate, insert, delete, add text", async () => {
	let pdf = await blankPdf();
	assert.equal(await pageCount(pdf), 1);
	pdf = await addBlank(pdf, 1);
	pdf = await duplicatePage(pdf, 0);
	assert.equal(await pageCount(pdf), 3);
	pdf = await rotatePage(pdf, 2, 90);
	pdf = await movePage(pdf, 2, 0);
	const doc = await PDFDocument.load(pdf);
	assert.equal(doc.getPage(0).getRotation().angle, 90);
	assert.equal(doc.getPage(1).getRotation().angle, 0);
	pdf = await insertPdf(pdf, await blankPdf(), 1);
	assert.equal(await pageCount(pdf), 4);
	pdf = await removePage(pdf, 0);
	assert.equal(await pageCount(pdf), 3);
	const before = pdf.length;
	pdf = await addText(pdf, 0, 0.1, 0.1, "Hello", 14);
	assert.ok(pdf.length > before);
	await assert.rejects(addText(await rotatePage(pdf, 0, 90), 0, 0.5, 0.5, "x"), /upright/);
	let one = await blankPdf();
	await assert.rejects(removePage(one, 0));
	one = await addBlank(one, 0);
	assert.equal(await pageCount(one), 2);
});

void test("T-15 spreadsheet round trip keeps values, sheets and types", () => {
	const book = [{ name: "People", data: [["Name", "Age", "Member"], ["Ann", 31, true], ["Bo", null, false]] }, { name: "Empty", data: [[]] }];
	for (const ext of ["xlsx", "ods", "xls"]) {
		const back = readBook(writeBook(book, ext));
		assert.deepEqual(back.map((s) => s.name), ["People", "Empty"], ext);
		assert.deepEqual(back[0].data[1], ["Ann", 31, true], ext);
		assert.equal(back[0].data[2][0], "Bo", ext);
	}
	assert.equal(coerce("42"), 42);
	assert.equal(coerce(" -1.5e3 "), -1500);
	assert.equal(coerce("TRUE"), true);
	assert.equal(coerce(""), null);
	assert.equal(coerce("007a"), "007a");
	assert.deepEqual([0, 25, 26, 27, 701, 702].map(columnName), ["A", "Z", "AA", "AB", "ZZ", "AAA"]);
});

void test("T-16 rainbow: syntax tokens, indent levels, bracket depths", async () => {
	Object.assign(global, { window: global });
	const { decodeMarkup, highlight, rainbowLang } = await import("./rainbow.ts");
	const { bracketDepths, indentLevels, indentUnit, lineSeparator } = await import("./text.ts");
	assert.deepEqual(decodeMarkup('a<span class="keyword">if</span> &amp;<span class="string">"x"</span>'), [{ from: 1, to: 3, name: "keyword" }, { from: 5, to: 8, name: "string" }]);
	const sql = "SELECT name FROM users -- all\nWHERE id = 'a';";
	const tokens = highlight(sql, "sql");
	const at = (name: string) => tokens.filter((t) => t.name === name).map((t) => sql.slice(t.from, t.to));
	assert.ok(at("keyword").some((w) => /select/i.test(w)), JSON.stringify(tokens));
	assert.ok(at("string").includes("'a'"), JSON.stringify(tokens));
	assert.ok(at("comment").some((w) => w.startsWith("--")), JSON.stringify(tokens));
	assert.equal(rainbowLang("bash"), "shell");
	assert.equal(rainbowLang("typescript"), "javascript");
	assert.equal(lineSeparator("a\nb\n"), "\n");
	assert.equal(lineSeparator("one line"), "\n");
	assert.equal(lineSeparator("a\r\nb\r\n"), "\r\n");
	assert.equal(lineSeparator("a\rb\rc\n"), "\r");
	assert.deepEqual(indentUnit("a\n    b\n        c\n"), { tab: false, size: 4 });
	assert.deepEqual(indentUnit("a\n\tb\n"), { tab: true, size: 1 });
	assert.deepEqual(indentLevels("        ", { tab: false, size: 4 }), [[0, 4], [4, 8]]);
	assert.deepEqual(indentLevels("\t\t", { tab: true, size: 1 }), [[0, 1], [1, 2]]);
	assert.deepEqual(bracketDepths("f(a[1], {b: (2)})", 0, 17), [[1, 0], [3, 1], [5, 1], [8, 1], [12, 2], [14, 2], [15, 1], [16, 0]]);
});

void test("T-17 isSigned spots a signature dictionary only", async () => {
	const plain = await blankPdf();
	assert.equal(isSigned(plain), false);
	const signed = new TextEncoder().encode("%PDF-1.7\n1 0 obj << /Type /Sig /ByteRange [0 10 20 30] >> endobj");
	assert.equal(isSigned(signed), true);
});
