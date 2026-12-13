import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
	type Dxf, aciHex, addEnt, legible, arcPath, bytesToRaw, colorOf, dxfText, isBinaryDxf, moveEnt, nearestAci, num, parseDxf,
	plainText, polyPath, rawToBytes, removeEnt, setColor, setLayer, setText, shapesOf, smoothPath, splinePoints, str,
} from "./dxf.ts";

const sample = bytesToRaw(readFileSync(new URL("../samples/floor-plan.dxf", import.meta.url)));
const pairs = (...p: (string | number)[]) => p.map(String);

function doc(version: string, entities: (string | number)[], eol = "\n"): string {
	return [
		...pairs(0, "SECTION", 2, "HEADER", 9, "$ACADVER", 1, version, 9, "$HANDSEED", 5, "2F", 0, "ENDSEC"),
		...pairs(0, "SECTION", 2, "TABLES", 0, "TABLE", 2, "LAYER", 0, "LAYER", 2, "0", 70, 0, 62, 7, 0, "LAYER", 2, "RED", 70, 0, 62, 1, 0, "LAYER", 2, "OFF", 70, 0, 62, -3, 0, "ENDTAB"),
		...pairs(0, "TABLE", 2, "BLOCK_RECORD", 0, "BLOCK_RECORD", 5, "1F", 2, "*Model_Space", 0, "ENDTAB", 0, "ENDSEC"),
		...pairs(0, "SECTION", 2, "ENTITIES"), ...pairs(...entities), ...pairs(0, "ENDSEC", 0, "EOF"),
	].join(eol) + eol;
}

const LINE = [0, "LINE", 5, "2A", 8, "0", 10, 1, 20, 2, 30, 0, 11, 4, 21, 6, 31, 0];
const MIRRORED = [0, "CIRCLE", 5, "2B", 8, "RED", 10, 5, 20, 5, 30, 0, 40, 2, 210, 0, 220, 0, 230, -1];
const INSERT = [0, "INSERT", 5, "2C", 8, "0", 66, 1, 2, "B", 10, 0, 20, 0, 0, "ATTRIB", 8, "0", 10, 1, 20, 1, 40, 1, 1, "tag", 0, "SEQEND", 8, "0"];
const POLY = [0, "POLYLINE", 8, "0", 66, 1, 70, 1, 0, "VERTEX", 8, "0", 10, 0, 20, 0, 0, "VERTEX", 8, "0", 10, 3, 20, 0, 0, "SEQEND", 8, "0"];

void test("a DXF saves back byte for byte when nothing changed", () => {
	assert.equal(dxfText(parseDxf(sample)), sample);
	const crlf = doc("AC1009", LINE, "\r\n");
	assert.equal(dxfText(parseDxf(crlf)), crlf);
	assert.equal(isBinaryDxf(bytes("AutoCAD Binary DXF\r\n\x1a\0")), true);
	assert.throws(() => parseDxf("hello\nworld\n"), /group code/);
});

void test("the sample floor plan reads with its layers, blocks and every entity drawable", () => {
	const d = parseDxf(sample);
	assert.equal(d.version, "AC1024");
	assert.equal(d.ents.length, 19);
	assert.ok(d.blocks.has("CHAIR"));
	assert.equal(d.layers.get("DOORS")?.color, 1);
	for (const e of d.ents) assert.ok(shapesOf(d, e)?.length, `${e.type} draws`);
	const hatch = d.ents.find((e) => e.type === "HATCH");
	assert.ok(hatch);
	assert.match((shapesOf(d, hatch)?.[0] as { d: string }).d, /^M5650 3550L8950 3550L8950 5950L5650 5950Z$/);
	const label = d.ents.find((e) => e.type === "MTEXT");
	assert.ok(label);
	assert.equal((shapesOf(d, label)?.[0] as { text: string }).text, "Living room\n32 m²");
});

void test("arcs, bulges and splines become the right path", () => {
	assert.equal(polyPath([{ x: 0, y: 0, b: 1 }, { x: 2, y: 0, b: 0 }], false), "M0 0A1 1 0 0 1 2 0");
	assert.equal(polyPath([{ x: 0, y: 0, b: -0.5 }, { x: 1, y: 0, b: 0 }, { x: 1, y: 1, b: 0 }], true).endsWith("Z"), true);
	assert.equal(arcPath(0, 0, 1, 0, 90), "M1 0A1 1 0 0 1 0 1");
	assert.equal(arcPath(0, 0, 1, 270, 90), "M0 -1A1 1 0 0 1 0 1");
	assert.match(arcPath(0, 0, 1, 10, 10), /A1 1 0 1 1 -1 0/);
	const pts = splinePoints(2, [0, 0, 0, 1, 1, 1], [[0, 0], [1, 2], [2, 0]], []);
	assert.deepEqual(pts[0], [0, 0]);
	assert.deepEqual(pts.at(-1), [2, 0]);
	const mid = pts[Math.floor(pts.length / 2)];
	assert.ok(Math.abs(mid[0] - 1) < 1e-9 && Math.abs(mid[1] - 1) < 1e-9);
	const smooth = smoothPath([[0, 0], [1, 1], [2, 0], [3, 1]], false);
	assert.equal(smooth.match(/C/g)?.length, 3);
	assert.match(smooth, /^M0 0C.* 1 1C.* 2 0C.* 3 1$/);
});

void test("colors: ACI table, ByLayer, ByBlock, layer off", () => {
	assert.equal(aciHex(1), "#ff0000");
	assert.equal(aciHex(5), "#0000ff");
	assert.equal(aciHex(250), "#333333");
	assert.equal(nearestAci(aciHex(30)), 30);
	assert.equal(nearestAci("#ff0000"), 1);
	const d = parseDxf(doc("AC1015", [...LINE, ...MIRRORED, 0, "LINE", 8, "0", 62, 0, 10, 0, 20, 0, 11, 1, 21, 1]));
	assert.equal(colorOf(d, d.ents[0], "0", false), "fg");
	assert.equal(colorOf(d, d.ents[1], "RED", false), "#ff0000");
	assert.equal(colorOf(d, d.ents[2], "0", false), "block");
	assert.equal(colorOf(d, d.ents[0], "0", true), "block");
	assert.equal(d.layers.get("OFF")?.on, false);
	assert.equal(legible("#0000ff", true), "#7373ff");
	assert.equal(legible("#0000ff", false), "#0000ff");
	assert.equal(legible("#ffff00", false), "#a6a600");
	assert.equal(legible("#ff0000", true), "#ff0000");
});

void test("text: MTEXT formatting, %% codes and \\U+ escapes become plain text", () => {
	assert.equal(plainText("{\\fArial|b1;Living}\\Proom \\U+00B2 %%c50", true), "Living\nroom ² ⌀50");
	assert.equal(plainText("1\\S1/2; in \\{x\\}", true), "11/2 in {x}");
	assert.equal(plainText("45%%d", false), "45°");
});

const changedLines = (a: Dxf, b: Dxf) => a.lines.filter((l, k) => b.lines[k] !== l).length;

void test("moving changes only the moved points, mirrored entities the other way, attributes with their block", () => {
	const d = parseDxf(doc("AC1015", [...LINE, ...MIRRORED, ...INSERT]));
	const moved = moveEnt(d, 0, 10, -1);
	assert.equal(changedLines(d, moved), 4);
	assert.deepEqual([num(moved.ents[0], 10), num(moved.ents[0], 20), num(moved.ents[0], 11), num(moved.ents[0], 21)], [11, 1, 14, 5]);
	assert.equal(num(moveEnt(d, 1, 3, 0).ents[1], 10), 2);
	const block = moveEnt(d, 2, 5, 5).ents[2];
	assert.deepEqual([num(block, 10), num(block.subs[0], 10), num(block.subs[0], 20)], [5, 6, 6]);
});

void test("deleting a polyline takes its vertices; color, layer and text edits touch one record", () => {
	const d = parseDxf(doc("AC1009", [...LINE, ...POLY]));
	const gone = removeEnt(d, 1);
	assert.equal(gone.ents.length, 1);
	assert.equal(dxfText(gone), doc("AC1009", LINE));

	const red = setColor(d, 0, 1);
	assert.equal(num(red.ents[0], 62), 1);
	assert.equal(red.ents[0].pairs.findIndex((q) => q[0] === 62), red.ents[0].pairs.findIndex((q) => q[0] === 8) + 1);
	assert.equal(dxfText(setColor(red, 0, undefined)), dxfText(d));

	const moved = setLayer(d, 1, "RED");
	assert.deepEqual([moved.ents[1], ...moved.ents[1].subs].map((r) => str(r, 8)), ["RED", "RED", "RED", "RED"]);

	const long = `${"a".repeat(560)} สวัสดี`;
	const m = parseDxf(doc("AC1024", [0, "MTEXT", 5, "30", 8, "0", 10, 0, 20, 0, 40, 1, 1, "old"]));
	const t = setText(m, 0, long);
	const codes = t.ents[0].pairs.filter((q) => q[0] === 3 || q[0] === 1);
	assert.deepEqual(codes.map((q) => [q[0], q[1].length]), [[3, 250], [3, 250], [1, 60 + 1 + 6 * 7]]);
	assert.equal((shapesOf(t, t.ents[0])?.[0] as { text: string }).text, long);
});

void test("new entities: R2000+ get a handle, owner and subclass markers; R12 gets a plain POLYLINE", () => {
	const d = parseDxf(doc("AC1015", LINE));
	const added = addEnt(d, { type: "line", a: [0, 0], b: [3, 4] }, "RED", 3);
	const e = added.ents[1];
	assert.equal(str(e, 5), "2F");
	assert.equal(str(e, 330), "1F");
	assert.deepEqual(e.pairs.filter((q) => q[0] === 100).map((q) => q[1]), ["AcDbEntity", "AcDbLine"]);
	assert.equal(added.lines[(added.header.get("$HANDSEED") ?? 0) * 2 + 1], "30");
	const two = addEnt(added, { type: "text", at: [1, 1], h: 2, text: "Hi" }, "0");
	assert.equal(str(two.ents[2], 5), "30");

	const r12 = addEnt(parseDxf(doc("AC1009", LINE)), { type: "rect", a: [0, 0], b: [2, 1] }, "0");
	const rect = r12.ents[1];
	assert.equal(rect.type, "POLYLINE");
	assert.deepEqual(rect.subs.map((s) => s.type), ["VERTEX", "VERTEX", "VERTEX", "VERTEX", "SEQEND"]);
	assert.equal(rect.pairs.some((q) => q[0] === 5), false);
	assert.equal((shapesOf(r12, rect)?.[0] as { d: string }).d, "M0 0L2 0L2 1L0 1Z");
});

void test("bytes the editor doesn't touch survive in any code page", () => {
	const raw = bytesToRaw(Uint8Array.from([...doc("AC1015", [...LINE, 0, "TEXT", 8, "0", 10, 0, 20, 0, 40, 1, 1, "caf\xe9"])].map((c) => c.charCodeAt(0))));
	const out = rawToBytes(dxfText(moveEnt(parseDxf(raw), 0, 1, 1)));
	assert.ok(out.includes(0xe9));
	assert.equal(parseDxf(raw).utf8, false);
});

function bytes(s: string): Uint8Array {
	return Uint8Array.from(s, (c) => c.charCodeAt(0));
}
