import assert from "node:assert/strict";
import { test } from "node:test";
import { deflateRawSync, gzipSync } from "node:zlib";
import { gunzip, listTar, listZip, previewEntry, readEntry, readText } from "./containers.ts";
import { aiffToWav, docxText, odfText, odsTable, officeContent, parseCsv, parseGeo, pptxText, sharedStrings, xlsxTable } from "./extract.ts";
import { SECTIONS, allExtensions, extensionsOf, kindOf, langOf, mimeOf, sectionsOf } from "./formats.ts";
import { decodeText, hexDump, looksText, sniff, strings } from "./sniff.ts";

const bytes = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));

function zip(files: Record<string, string>, prefix = ""): Uint8Array {
	const enc = new TextEncoder();
	const local: Buffer[] = [];
	const central: Buffer[] = [];
	let offset = 0;
	for (const [name, text] of Object.entries(files)) {
		const n = Buffer.from(enc.encode(name));
		const raw = Buffer.from(enc.encode(text));
		const data = deflateRawSync(raw);
		const lh = Buffer.alloc(30);
		lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(8, 8);
		lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(n.length, 26);
		const ch = Buffer.alloc(46);
		ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(8, 10);
		ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(offset, 42);
		local.push(lh, n, data);
		central.push(ch, n);
		offset += 30 + n.length + data.length;
	}
	const cd = Buffer.concat(central);
	const end = Buffer.alloc(22);
	end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 10);
	end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
	return new Uint8Array(Buffer.concat([Buffer.from(prefix, "latin1"), ...local, cd, end]));
}

function tar(files: Record<string, string>): Uint8Array {
	const blocks: Buffer[] = [];
	for (const [name, text] of Object.entries(files)) {
		const h = Buffer.alloc(512);
		h.write(name, 0, "latin1");
		h.write(text.length.toString(8).padStart(11, "0"), 124, "latin1");
		h.write("0", 156, "latin1");
		h.write("ustar", 257, "latin1");
		const body = Buffer.alloc(Math.ceil(text.length / 512) * 512);
		body.write(text, 0, "latin1");
		blocks.push(h, body);
	}
	return new Uint8Array(Buffer.concat([...blocks, Buffer.alloc(1024)]));
}

void test("T-1 every fileinfo section has extensions, and each extension maps to a section", () => {
	assert.equal(SECTIONS.length, 25);
	assert.ok(SECTIONS.every(([, list]) => list.split(" ").length >= 4));
	assert.deepEqual(sectionsOf("archive.tar.gz"), ["Compressed Files"]);
	assert.deepEqual(sectionsOf("model.FBX"), ["3D Image Files"]);
	assert.ok(sectionsOf("x.bin").length >= 4);
	assert.deepEqual(sectionsOf("x.unknownext"), []);
	assert.deepEqual(extensionsOf("a.tar.gz"), ["tar.gz", "gz"]);
});

void test("T-2 registration list is single-segment and includes the explicit kinds", () => {
	const exts = allExtensions();
	assert.ok(exts.every((e) => !e.includes(".")));
	assert.ok(exts.includes("gz") && exts.includes("docx") && exts.includes("tiff"));
	assert.equal(new Set(exts).size, exts.length);
	assert.equal(kindOf("FBX"), "model");
	assert.equal(kindOf("docx"), "word");
	assert.equal(kindOf("xlsx"), "sheet");
	assert.equal(kindOf("pdf"), "pdf");
	assert.equal(langOf("py"), "python");
	assert.equal(langOf("rs"), "rust");
	assert.equal(langOf("ts"), "typescript");
	assert.ok(["mp3", "wav", "flac", "ogg", "m4a", "opus"].every((e) => kindOf(e) === "media"));
	assert.ok(exts.includes("rs") && exts.includes("go") && exts.includes("rb"));
});

void test("T-3 sniffing by content, not by name", () => {
	assert.equal(sniff(bytes("PK\x03\x04rest"))?.kind, "zip");
	assert.equal(sniff(bytes("%PDF-1.7"))?.kind, "pdf");
	assert.equal(sniff(bytes("\x00\x00\x00\x18ftypheic"))?.label, "HEIF image (heic)");
	assert.equal(sniff(bytes("\x00\x00\x00\x18ftypM4V "))?.kind, "media");
	assert.equal(sniff(bytes("RIFF\x00\x00\x00\x00WAVEfmt "))?.label, "WAV audio");
	assert.equal(sniff(bytes("RIFF\x00\x00\x00\x00AVI LIST"))?.label, "AVI video");
	assert.equal(sniff(bytes("FORM\x00\x00\x00\x00AIFF"))?.label, "AIFF audio");
	assert.equal(sniff(bytes("Kaydara FBX Binary  \x00"))?.kind, "model");
	assert.equal(sniff(bytes("\x1f\x8b\x08\x00"))?.kind, "archive");
	assert.equal(sniff(bytes("MZ\x90\x00"))?.label, "Windows executable (PE)");
	const iso = new Uint8Array(0x8010);
	iso.set(bytes("CD001"), 0x8001);
	assert.equal(sniff(iso)?.label, "ISO 9660 disc image");
	assert.equal(sniff(bytes("hello world")), undefined);
});

void test("T-4 text detection and decoding (BOMs, UTF-8, binary)", () => {
	assert.ok(looksText(new TextEncoder().encode("สวัสดี, world\n")));
	assert.ok(!looksText(bytes("abc\x00def")));
	assert.ok(!looksText(bytes("\x01\x02\x03\x04\x05\x06abc")));
	assert.equal(decodeText(Uint8Array.from([0xff, 0xfe, 0x41, 0x00, 0x42, 0x00])), "AB");
	assert.equal(decodeText(Uint8Array.from([0xef, 0xbb, 0xbf, 0x41])), "A");
});

void test("T-5 strings and hex dump for binary formats", () => {
	const ascii = [0, 0, ...bytes("Hello there"), 1, ...bytes("ab"), 1, 1];
	const b = new Uint8Array([...ascii, ...Buffer.from("Word text", "utf16le")]);
	assert.equal(ascii.length % 2, 0);
	const found = strings(b);
	assert.ok(found.includes("Hello there"));
	assert.ok(found.includes("Word text"));
	assert.ok(!found.includes("ab"));
	assert.match(hexDump(bytes("PK\x03\x04")), /^00000000 {2}50 4b 03 04 +\|PK\.\.\|$/);
});

void test("T-6 zip listing and reading, also with a prefix before the archive (CRX)", async () => {
	for (const prefix of ["", "Cr24\x03\x00\x00\x00junkjunk"]) {
		const z = listZip(zip({ "a.txt": "first", "dir/QuickLook/Thumbnail.jpg": "jpg", "b.txt": "second" }, prefix));
		assert.deepEqual(z.entries.map((e) => e.name), ["a.txt", "dir/QuickLook/Thumbnail.jpg", "b.txt"]);
		assert.equal(await readText(z, "b.txt"), "second");
		assert.equal(new TextDecoder().decode(await readEntry(z, z.entries[0])), "first");
		assert.equal(previewEntry(z.entries)?.name, "dir/QuickLook/Thumbnail.jpg");
	}
	assert.throws(() => listZip(bytes("not a zip at all, no directory")), /central directory/);
});

void test("T-7 tar listing, gzip unpacking", async () => {
	const t = tar({ "pkg/readme.txt": "hi", "pkg/data.bin": "x".repeat(700) });
	assert.deepEqual(listTar(t), [{ name: "pkg/readme.txt", size: 2 }, { name: "pkg/data.bin", size: 700 }]);
	const back = await gunzip(new Uint8Array(gzipSync(t)));
	assert.equal(listTar(back).length, 2);
});

void test("T-8 Office Open XML and OpenDocument text", () => {
	assert.deepEqual(docxText('<w:p><w:r><w:t>Hello</w:t></w:r><w:r><w:t xml:space="preserve"> world &amp; co</w:t></w:r></w:p><w:p></w:p><w:p><w:r><w:t>Two</w:t></w:r></w:p>'), ["Hello world & co", "Two"]);
	assert.deepEqual(pptxText("<a:p><a:r><a:t>Title</a:t></a:r></a:p><a:p><a:r><a:t>Point</a:t></a:r></a:p>"), ["Title", "Point"]);
	assert.deepEqual(odfText('<text:h text:outline-level="1">Head</text:h><text:p>A<text:s/>B<text:span> c</text:span></text:p>'), ["Head", "A B c"]);
});

void test("T-9 spreadsheet tables: xlsx shared strings, gaps, inline strings; ods repeats", () => {
	const shared = sharedStrings("<sst><si><t>Name</t></si><si><r><t>Ag</t></r><r><t>e</t></r></si></sst>");
	assert.deepEqual(shared, ["Name", "Age"]);
	const sheet = '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>Ann</t></is></c><c r="C2"><v>31</v></c><c r="D2" t="b"><v>1</v></c></row>';
	assert.deepEqual(xlsxTable(sheet, shared), [["Name", "", "Age"], ["Ann", "", "31", "TRUE"]]);
	const ods = '<table:table><table:table-row><table:table-cell><text:p>a</text:p></table:table-cell><table:table-cell table:number-columns-repeated="2"><text:p>b</text:p></table:table-cell><table:table-cell table:number-columns-repeated="1000"/></table:table-row><table:table-row table:number-rows-repeated="5"><table:table-cell table:number-columns-repeated="1000"/></table:table-row></table:table>';
	assert.deepEqual(odsTable(ods), [["a", "b", "b"]]);
});

void test("T-10 officeContent picks the right reader from the zip contents", async () => {
	const docx = listZip(zip({ "[Content_Types].xml": "", "word/document.xml": "<w:p><w:t>Hi</w:t></w:p>" }));
	assert.deepEqual(await officeContent(docx), { text: ["Hi"] });
	const xlsx = listZip(zip({ "xl/worksheets/sheet2.xml": "", "xl/worksheets/sheet1.xml": '<row><c r="A1"><v>7</v></c></row>' }));
	assert.deepEqual(await officeContent(xlsx), { table: [["7"]], sheet: "xl/worksheets/sheet1.xml" });
	const pptx = listZip(zip({ "ppt/slides/slide10.xml": "<a:p><a:t>Ten</a:t></a:p>", "ppt/slides/slide2.xml": "<a:p><a:t>Two</a:t></a:p>" }));
	assert.deepEqual(await officeContent(pptx), { text: ["— Slide 1 —", "Two", "— Slide 2 —", "Ten"] });
	const odt = listZip(zip({ mimetype: "application/vnd.oasis.opendocument.text", "content.xml": "<text:p>Odt</text:p>" }));
	assert.deepEqual(await officeContent(odt), { text: ["Odt"] });
	assert.equal(await officeContent(listZip(zip({ "x.txt": "" }))), undefined);
});

void test("T-11 CSV: quotes, escaped quotes, newlines in cells, CRLF, delimiter detection", () => {
	assert.deepEqual(parseCsv('a,b\r\n"x, y","say ""hi"""\n"multi\nline",2'), [["a", "b"], ["x, y", 'say "hi"'], ["multi\nline", "2"]]);
	assert.deepEqual(parseCsv("a;b;c\n1;2;3"), [["a", "b", "c"], ["1", "2", "3"]]);
	assert.deepEqual(parseCsv("a\tb\n1\t2\n"), [["a", "b"], ["1", "2"]]);
});

void test("T-12 GIS coordinates from GPX, KML and OSM", () => {
	const gpx = '<gpx><wpt lat="1" lon="2"/><trk><trkseg><trkpt lon="100.5" lat="13.7"></trkpt><trkpt lat="13.8" lon="100.6"/></trkseg></trk></gpx>';
	assert.deepEqual(parseGeo(gpx), { tracks: [[[100.5, 13.7], [100.6, 13.8]]], points: [[2, 1]] });
	const kml = "<Point><coordinates>10,20,0</coordinates></Point><LineString><coordinates>1,2 3,4</coordinates></LineString>";
	assert.deepEqual(parseGeo(kml), { tracks: [[[1, 2], [3, 4]]], points: [[10, 20]] });
	assert.deepEqual(parseGeo('<osm><node id="1" lat="5" lon="6"/></osm>').points, [[6, 5]]);
});

void test("T-13 AIFF to WAV: header fields and big-endian samples swapped", () => {
	const comm = Buffer.alloc(18);
	comm.writeUInt16BE(1, 0); comm.writeUInt32BE(2, 2); comm.writeUInt16BE(16, 6);
	comm.writeUInt16BE(0x400e, 8); comm.writeUInt32BE(0xac440000, 10);
	const ssnd = Buffer.concat([Buffer.alloc(8), Buffer.from([0x12, 0x34, 0xab, 0xcd])]);
	const chunk = (id: string, body: Buffer) => { const h = Buffer.alloc(8); h.write(id, 0, "latin1"); h.writeUInt32BE(body.length, 4); return Buffer.concat([h, body]); };
	const body = Buffer.concat([Buffer.from("AIFF"), chunk("COMM", comm), chunk("SSND", ssnd)]);
	const form = Buffer.concat([Buffer.from("FORM"), Buffer.alloc(4), body]);
	const wav = aiffToWav(new Uint8Array(form));
	assert.ok(wav);
	const v = new DataView(wav.buffer);
	assert.equal(String.fromCharCode(...wav.subarray(0, 4)), "RIFF");
	assert.equal(v.getUint32(24, true), 44100);
	assert.equal(v.getUint16(34, true), 16);
	assert.deepEqual([...wav.subarray(44)], [0x34, 0x12, 0xcd, 0xab]);
	assert.equal(aiffToWav(new TextEncoder().encode("not aiff")), undefined);
});

void test("T-18 mimeOf types the blobs that Share Note uploads or skips", () => {
	assert.equal(mimeOf("cover.PNG"), "image/png");
	assert.equal(mimeOf("thumbnail.jpeg"), "image/jpeg");
	assert.equal(mimeOf("docProps/thumbnail.emf"), "image/emf");
	assert.equal(mimeOf("favicon.ico"), "image/x-icon");
	assert.equal(mimeOf("sample.m4v"), "video/mp4");
	assert.equal(mimeOf("sample.aif"), "audio/aiff");
	assert.equal(mimeOf("archive.tar.gz"), "application/octet-stream");
	assert.equal(mimeOf("noextension"), "application/octet-stream");
});
