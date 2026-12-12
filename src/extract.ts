import { type Zip, readText } from "./containers.ts";

export type Table = string[][];
export type Content = { text: string[] } | { table: Table; sheet?: string };

export function unescapeXml(s: string): string {
	return s.replace(/&(#x[0-9a-f]+|#\d+|lt|gt|amp|quot|apos);/gi, (m, e: string) => {
		if (e[0] === "#") return String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
		return ({ lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" } as Record<string, string>)[e.toLowerCase()] ?? m;
	});
}

function runs(xml: string, para: RegExp, run: RegExp): string[] {
	return xml.split(para).map((p) => {
		const tabbed = p.replace(/<(w:tab|text:tab)\b[^>]*\/>/g, "<w:t>\t</w:t>").replace(/<text:s\b[^>]*\/>/g, "<w:t> </w:t>");
		return [...tabbed.matchAll(run)].map((m) => unescapeXml(m[1])).join("");
	}).filter((t) => t.trim() !== "");
}

export function docxText(xml: string): string[] {
	return runs(xml, /<\/w:p>/, /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g);
}

export function pptxText(xml: string): string[] {
	return runs(xml, /<\/a:p>/, /<a:t(?:\s[^>]*)?>([^<]*)<\/a:t>/g);
}

export function odfText(xml: string): string[] {
	const body = xml.replace(/<text:(s|tab)\b[^>]*\/>/g, (_, t: string) => (t === "s" ? " " : "\t"));
	return [...body.matchAll(/<text:(p|h)\b[^>]*>([\s\S]*?)<\/text:\1>/g)]
		.map((m) => unescapeXml(m[2].replace(/<[^>]+>/g, "")))
		.filter((t) => t.trim() !== "");
}

function colIndex(ref: string): number {
	let n = 0;
	for (const ch of ref.replace(/\d+$/, "")) n = n * 26 + ch.charCodeAt(0) - 64;
	return n - 1;
}

export function xlsxTable(sheet: string, shared: string[]): Table {
	const rows: Table = [];
	for (const [, row] of sheet.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
		const cells: string[] = [];
		for (const m of row.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
			const attrs = m[1];
			const inner = m[2] ?? "";
			const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1];
			const type = /\bt="(\w+)"/.exec(attrs)?.[1];
			const v = unescapeXml(/<v>([\s\S]*?)<\/v>/.exec(inner)?.[1] ?? "");
			const value = type === "s" ? (shared[Number(v)] ?? "")
				: type === "inlineStr" ? unescapeXml([...inner.matchAll(/<t\b[^>]*>([^<]*)<\/t>/g)].map((t) => t[1]).join(""))
				: type === "b" ? (v === "1" ? "TRUE" : "FALSE") : v;
			cells[ref ? colIndex(ref) : cells.length] = value;
		}
		rows.push(Array.from(cells, (c) => c ?? ""));
	}
	return rows;
}

export function sharedStrings(xml: string): string[] {
	return [...xml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
		unescapeXml([...m[1].matchAll(/<t\b[^>]*>([^<]*)<\/t>/g)].map((t) => t[1]).join("")));
}

export function odsTable(xml: string): Table {
	const first = /<table:table\b[\s\S]*?<\/table:table>/.exec(xml)?.[0] ?? "";
	const rows: Table = [];
	for (const [, row] of first.matchAll(/<table:table-row\b[^>]*>([\s\S]*?)<\/table:table-row>/g)) {
		const cells: string[] = [];
		for (const m of row.matchAll(/<table:(?:covered-)?table-cell\b([^>]*?)(?:\/>|>([\s\S]*?)<\/table:(?:covered-)?table-cell>)/g)) {
			const repeat = Math.min(Number(/number-columns-repeated="(\d+)"/.exec(m[1])?.[1] ?? 1), 64);
			const text = odfText(m[2] ?? "").join("\n");
			for (let i = 0; i < repeat; i++) cells.push(text);
		}
		while (cells.length && cells[cells.length - 1] === "") cells.pop();
		rows.push(cells);
	}
	while (rows.length && rows[rows.length - 1].length === 0) rows.pop();
	return rows;
}

const bySlideNumber = (a: string, b: string) => Number(/(\d+)\.xml$/.exec(a)?.[1]) - Number(/(\d+)\.xml$/.exec(b)?.[1]);

export async function officeContent(zip: Zip): Promise<Content | undefined> {
	const names = zip.entries.map((e) => e.name);
	const doc = await readText(zip, "word/document.xml");
	if (doc) return { text: docxText(doc) };
	const sheetName = names.filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort(bySlideNumber)[0];
	if (sheetName) {
		const shared = sharedStrings((await readText(zip, "xl/sharedStrings.xml")) ?? "");
		return { table: xlsxTable((await readText(zip, sheetName)) ?? "", shared), sheet: sheetName };
	}
	const slides = names.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort(bySlideNumber);
	if (slides.length) {
		const text: string[] = [];
		for (const [i, s] of slides.entries()) text.push(`— Slide ${i + 1} —`, ...pptxText((await readText(zip, s)) ?? ""));
		return { text };
	}
	const mime = (await readText(zip, "mimetype"))?.trim() ?? "";
	if (mime.startsWith("application/vnd.oasis.opendocument")) {
		const content = (await readText(zip, "content.xml")) ?? "";
		return mime.includes("spreadsheet") ? { table: odsTable(content) } : { text: odfText(content) };
	}
	return undefined;
}

export function parseCsv(text: string): Table {
	const firstLine = text.split("\n", 1)[0];
	const delim = [",", ";", "\t", "|"].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0];
	const rows: Table = [];
	let row: string[] = [];
	let cell = "";
	let quoted = false;
	for (let i = 0; i < text.length; i++) {
		const c = text[i];
		if (quoted) {
			if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
			else if (c === '"') quoted = false;
			else cell += c;
		} else if (c === '"' && cell === "") quoted = true;
		else if (c === delim) { row.push(cell); cell = ""; }
		else if (c === "\n" || c === "\r") {
			if (c === "\r" && text[i + 1] === "\n") i++;
			row.push(cell); rows.push(row); row = []; cell = "";
		} else cell += c;
	}
	if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
	return rows;
}

export interface Geo { tracks: [number, number][][]; points: [number, number][] }

export function parseGeo(xml: string): Geo {
	const num = (attrs: string, key: string) => Number(new RegExp(`\\b${key}="([-\\d.eE+]+)"`).exec(attrs)?.[1]);
	const tracks: [number, number][][] = [];
	const points: [number, number][] = [];
	for (const seg of xml.split(/<\/(?:trkseg|rte)>/)) {
		const line = [...seg.matchAll(/<(?:trkpt|rtept)\b([^>]*)>/g)].map((m): [number, number] => [num(m[1], "lon"), num(m[1], "lat")]);
		if (line.length) tracks.push(line);
	}
	for (const m of xml.matchAll(/<(?:wpt|node)\b([^>]*)>/g)) points.push([num(m[1], "lon"), num(m[1], "lat")]);
	for (const m of xml.matchAll(/<coordinates>([\s\S]*?)<\/coordinates>/g)) {
		const line = m[1].trim().split(/\s+/).map((t): [number, number] => {
			const [lon, lat] = t.split(",").map(Number);
			return [lon, lat];
		});
		if (line.length > 1) tracks.push(line);
		else points.push(...line);
	}
	const ok = (p: [number, number]) => Number.isFinite(p[0]) && Number.isFinite(p[1]);
	return { tracks: tracks.map((t) => t.filter(ok)).filter((t) => t.length), points: points.filter(ok) };
}

export function aiffToWav(b: Uint8Array): Uint8Array | undefined {
	const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
	const id = (o: number) => String.fromCharCode(...b.subarray(o, o + 4));
	if (id(0) !== "FORM" || !/^AIF[FC]$/.test(id(8))) return undefined;
	let channels = 0, bits = 0, rate = 0, swap = true, data: Uint8Array | undefined;
	for (let p = 12; p + 8 <= b.length; ) {
		const size = v.getUint32(p + 4);
		const body = p + 8;
		if (id(p) === "COMM") {
			channels = v.getUint16(body);
			bits = v.getUint16(body + 6);
			const exp = (v.getUint16(body + 8) & 0x7fff) - 16383;
			rate = (v.getUint32(body + 10) * 2 ** 32 + v.getUint32(body + 14)) * 2 ** (exp - 63);
			if (id(8) === "AIFC") {
				const codec = id(body + 18);
				if (codec === "sowt") swap = false;
				else if (codec !== "NONE") return undefined;
			}
		} else if (id(p) === "SSND") data = b.subarray(body + 8 + v.getUint32(body), body + size);
		p = body + size + (size % 2);
	}
	if (!data || !channels || !rate || ![8, 16, 24, 32].includes(bits)) return undefined;
	const width = bits / 8;
	const out = new Uint8Array(44 + data.length);
	const w = new DataView(out.buffer);
	out.set(Uint8Array.from("RIFF\0\0\0\0WAVEfmt ", (c) => c.charCodeAt(0)));
	w.setUint32(4, 36 + data.length, true);
	w.setUint32(16, 16, true);
	w.setUint16(20, 1, true);
	w.setUint16(22, channels, true);
	w.setUint32(24, Math.round(rate), true);
	w.setUint32(28, Math.round(rate) * channels * width, true);
	w.setUint16(32, channels * width, true);
	w.setUint16(34, bits, true);
	out.set(Uint8Array.from("data", (c) => c.charCodeAt(0)), 36);
	w.setUint32(40, data.length, true);
	for (let i = 0; i + width <= data.length; i += width) {
		for (let k = 0; k < width; k++) out[44 + i + k] = data[i + (swap ? width - 1 - k : k)];
		if (width === 1) out[44 + i] = (out[44 + i] + 128) & 0xff;
	}
	return out;
}
