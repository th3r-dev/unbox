import xlsx from "node-xlsx";

export type Cell = string | number | boolean | null;
export interface Book { name: string; data: Cell[][] }

const BOOK_TYPES: Record<string, "xlsx" | "xlsm" | "biff8" | "ods"> = { xlsx: "xlsx", xlsm: "xlsm", xls: "biff8", ods: "ods" };

export function readBook(bytes: Uint8Array): Book[] {
	return xlsx.parse<Cell[]>(bytes, { type: "array", raw: true, defval: null }).map((s) => ({ name: s.name, data: s.data.map((r) => Array.from(r, (v) => v ?? null)) }));
}

export function writeBook(sheets: Book[], ext: string): Uint8Array {
	const bookType = BOOK_TYPES[ext] ?? "xlsx";
	const out = xlsx.build(sheets.map((s) => ({ name: s.name, data: s.data, options: {} })), { writeOptions: { type: "array", bookType } }) as unknown as ArrayBuffer;
	return new Uint8Array(out);
}

export function coerce(text: string): Cell {
	const t = text.trim();
	if (t === "") return null;
	if (/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)) return Number(t);
	if (/^(true|false)$/i.test(t)) return t.toLowerCase() === "true";
	return text;
}

export function columnName(i: number): string {
	let s = "";
	for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
	return s;
}

export function width(data: Cell[][]): number {
	return data.reduce((w, r) => Math.max(w, r.length), 0);
}

export function canWrite(ext: string): boolean {
	return ext in BOOK_TYPES;
}
