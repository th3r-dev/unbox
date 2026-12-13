import ExcelJS from "exceljs";
import { type Book, type Cell, coerce, columnName, readBook, width, writeBook } from "./book.ts";

export interface Style { bold: boolean; italic: boolean; color?: string; fill?: string }
/** A style change; an empty color or fill ("") removes it. */
export type StylePatch = Partial<Style>;
/** Inclusive, zero-based, r0 <= r1 and c0 <= c1. */
export interface Range { r0: number; c0: number; r1: number; c1: number }
export type Pos = [number, number];

export interface CellView {
	/** What the grid shows. */
	text: string;
	/** What the cell editor starts with: the formula for formula cells. */
	input: string;
	number: boolean;
	style?: Style;
}

/** A workbook the sheet editor can show and change. Indexes are zero-based. */
export interface Grid {
	/** Whether formatting can be changed and saved (xlsx). */
	readonly styled: boolean;
	names(): string[];
	addSheet(): number;
	size(s: number): { rows: number; cols: number };
	view(s: number, r: number, c: number): CellView;
	value(s: number, r: number, c: number): Cell;
	set(s: number, r: number, c: number, input: string): void;
	/** Applies a style change to every cell of the range; null clears formatting. */
	format(s: number, range: Range, patch: StylePatch | null): void;
	insertRow(s: number, at: number): void;
	insertCol(s: number, at: number): void;
	deleteRows(s: number, at: number, count: number): void;
	deleteCols(s: number, at: number, count: number): void;
	snapshot(s: number): unknown;
	restore(s: number, snap: unknown): void;
	write(): Promise<Uint8Array>;
}

export function rangeOf(a: Pos, b: Pos): Range {
	return { r0: Math.min(a[0], b[0]), c0: Math.min(a[1], b[1]), r1: Math.max(a[0], b[0]), c1: Math.max(a[1], b[1]) };
}

export function rangeRef(g: Range): string {
	const one = (r: number, c: number) => `${columnName(c)}${r + 1}`;
	return g.r0 === g.r1 && g.c0 === g.c1 ? one(g.r0, g.c0) : `${one(g.r0, g.c0)}:${one(g.r1, g.c1)}`;
}

/** Moves a cell by (dr, dc), never above or left of A1, at most one past the last row and column. */
export function moveIn(p: Pos, dr: number, dc: number, rows: number, cols: number): Pos {
	return [Math.max(0, Math.min(rows, p[0] + dr)), Math.max(0, Math.min(cols, p[1] + dc))];
}

const quote = (v: string) => (/[\t\n\r"]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export function toTsv(rows: string[][]): string {
	return rows.map((r) => r.map(quote).join("\t")).join("\n");
}

/** Tab-separated text as spreadsheets put it on the clipboard: quoted cells may hold tabs and newlines. */
export function parseTsv(text: string): string[][] {
	const rows: string[][] = [];
	let row: string[] = [];
	let cell = "";
	let quoted = false;
	for (let i = 0; i < text.length; i++) {
		const ch = text[i];
		if (quoted) {
			if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
			else if (ch === '"') quoted = false;
			else cell += ch;
		} else if (ch === '"' && cell === "") quoted = true;
		else if (ch === "\t") { row.push(cell); cell = ""; }
		else if (ch === "\n" || ch === "\r") {
			if (ch === "\r" && text[i + 1] === "\n") i++;
			row.push(cell); rows.push(row); row = []; cell = "";
		} else cell += ch;
	}
	if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
	return rows;
}

/** A name for a palette color, for its label and tooltip: "Light blue" and the like. */
export function colorName(hex: string): string {
	const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
	const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
	if (d < 0.08) return max > 0.85 ? "White" : max < 0.15 ? "Black" : "Gray";
	const h = (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
	const hue = [[15, "red"], [40, "orange"], [65, "yellow"], [160, "green"], [195, "teal"], [235, "blue"], [290, "purple"], [335, "pink"], [360, "red"]] as const;
	const name = hue.find(([top]) => h < top)?.[1] ?? "red";
	const l = (max + min) / 2;
	const word = name[0].toUpperCase() + name.slice(1);
	return l > 0.7 ? `Light ${name}` : l < 0.35 ? `Dark ${name}` : word;
}

export function sumCount(values: Cell[]): { sum: number; count: number; numbers: number } {
	let sum = 0, count = 0, numbers = 0;
	for (const v of values) {
		if (v === null || v === "") continue;
		count++;
		if (typeof v === "number") { sum += v; numbers++; }
	}
	return { sum, count, numbers };
}

const hex = (argb?: string) => (argb && /^[0-9a-f]{8}$/i.test(argb) ? `#${argb.slice(2).toLowerCase()}` : undefined);
const argb = (h: string) => `FF${h.replace("#", "").toUpperCase()}`;

const colNumber = (letters: string) => [...letters.toUpperCase()].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);

/** Where a merged range like "D5:E6" lands after `del` rows or columns at zero-based `at` are removed and `ins` inserted. Null when deleting cuts it. */
export function shiftMerge(ref: string, axis: "row" | "col", at: number, del: number, ins: number): string | null {
	const m = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/i.exec(ref);
	if (!m) return null;
	let [top, left, bottom, right] = [Number(m[2]) - 1, colNumber(m[1]) - 1, Number(m[4]) - 1, colNumber(m[3]) - 1];
	let [lo, hi] = axis === "row" ? [top, bottom] : [left, right];
	if (del && hi >= at && lo < at + del) return null;
	const by = ins - del;
	if (lo >= at) { lo += by; hi += by; } else if (hi >= at) hi += by;
	if (axis === "row") [top, bottom] = [lo, hi]; else [left, right] = [lo, hi];
	return `${columnName(left)}${top + 1}:${columnName(right)}${bottom + 1}`;
}

class ExcelGrid implements Grid {
	readonly styled = true;
	private wb: ExcelJS.Workbook;
	constructor(wb: ExcelJS.Workbook) { this.wb = wb; }

	private ws(s: number): ExcelJS.Worksheet { return this.wb.worksheets[s]; }
	names(): string[] { return this.wb.worksheets.map((w) => w.name); }
	addSheet(): number { this.wb.addWorksheet(`Sheet${this.wb.worksheets.length + 1}`); return this.wb.worksheets.length - 1; }
	size(s: number) { const w = this.ws(s); return { rows: w.rowCount, cols: w.columnCount }; }

	value(s: number, r: number, c: number): Cell {
		const v = this.ws(s).findCell(r + 1, c + 1)?.value;
		if (v === null || v === undefined) return null;
		if (typeof v === "object" && "result" in v) return (v.result ?? null) as Cell;
		if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return v;
		return this.ws(s).findCell(r + 1, c + 1)?.text ?? null;
	}

	view(s: number, r: number, c: number): CellView {
		const cell = this.ws(s).findCell(r + 1, c + 1);
		if (!cell) return { text: "", input: "", number: false };
		const v = cell.value;
		const text = v instanceof Date ? v.toISOString().slice(0, 10) : cell.text;
		const formula = typeof v === "object" && v !== null && "formula" in v && typeof v.formula === "string" ? v.formula : undefined;
		const font = cell.style.font;
		const fill = cell.style.fill?.type === "pattern" && cell.style.fill.pattern === "solid" ? hex(cell.style.fill.fgColor?.argb) : undefined;
		const style: Style = { bold: Boolean(font?.bold), italic: Boolean(font?.italic), color: hex(font?.color?.argb), fill };
		const plain = !style.bold && !style.italic && !style.color && !style.fill;
		const input = formula ? `=${formula}` : text;
		// a formula typed here has no result until a spreadsheet app computes it: show the formula
		return { text: formula && text === "" ? input : text, input, number: typeof this.value(s, r, c) === "number", style: plain ? undefined : style };
	}

	set(s: number, r: number, c: number, input: string): void {
		const cell = this.ws(s).getCell(r + 1, c + 1);
		cell.value = input.startsWith("=") && input.length > 1 ? { formula: input.slice(1) } : coerce(input);
	}

	format(s: number, g: Range, patch: StylePatch | null): void {
		const w = this.ws(s);
		for (let r = g.r0; r <= g.r1; r++) for (let c = g.c0; c <= g.c1; c++) {
			const cell = w.getCell(r + 1, c + 1);
			// cells read from a file share style objects: give each cell its own copy before changing it
			const style: Partial<ExcelJS.Style> = { ...cell.style };
			if (!patch) { delete style.font; delete style.fill; cell.style = style; continue; }
			const font: Partial<ExcelJS.Font> = { ...style.font };
			if (patch.bold !== undefined) font.bold = patch.bold;
			if (patch.italic !== undefined) font.italic = patch.italic;
			if (patch.color === "") delete font.color;
			else if (patch.color !== undefined) font.color = { argb: argb(patch.color) };
			style.font = font;
			if (patch.fill === "") delete style.fill;
			else if (patch.fill !== undefined) style.fill = { type: "pattern", pattern: "solid", fgColor: { argb: argb(patch.fill) } };
			cell.style = style;
		}
	}

	insertRow(s: number, at: number): void { this.splice(s, "row", at, 0, 1); }
	insertCol(s: number, at: number): void { this.splice(s, "col", at, 0, 1); }
	deleteRows(s: number, at: number, count: number): void { this.splice(s, "row", at, count, 0); }
	deleteCols(s: number, at: number, count: number): void { this.splice(s, "col", at, count, 0); }

	/** ExcelJS moves cells but not merged ranges: unmerge, splice, merge again where the cells went. */
	private splice(s: number, axis: "row" | "col", at: number, del: number, ins: number): void {
		const w = this.ws(s);
		const merges = [...w.model.merges];
		for (const m of merges) w.unMergeCells(m);
		if (axis === "row") w.spliceRows(at + 1, del, ...Array.from({ length: ins }, () => []));
		else w.spliceColumns(at + 1, del, ...Array.from({ length: ins }, () => []));
		for (const m of merges) {
			const moved = shiftMerge(m, axis, at, del, ins);
			if (moved) w.mergeCells(moved);
		}
	}
	snapshot(s: number): unknown { return structuredClone(this.ws(s).model); }
	restore(s: number, snap: unknown): void { this.ws(s).model = structuredClone(snap) as ExcelJS.WorksheetModel; }
	async write(): Promise<Uint8Array> { return new Uint8Array(await this.wb.xlsx.writeBuffer()); }
}

/** Values only, through SheetJS: xls, ods and xlsm (ExcelJS would drop xlsm macros). */
class ValueGrid implements Grid {
	readonly styled = false;
	private books: Book[];
	private ext: string;
	constructor(books: Book[], ext: string) { this.books = books; this.ext = ext; }

	private data(s: number): Cell[][] { return this.books[s].data; }
	names(): string[] { return this.books.map((b) => b.name); }
	addSheet(): number { this.books.push({ name: `Sheet${this.books.length + 1}`, data: [[]] }); return this.books.length - 1; }
	size(s: number) { return { rows: this.data(s).length, cols: width(this.data(s)) }; }
	value(s: number, r: number, c: number): Cell { return this.data(s)[r]?.[c] ?? null; }

	view(s: number, r: number, c: number): CellView {
		const v = this.value(s, r, c);
		const text = v === null ? "" : String(v);
		return { text, input: text, number: typeof v === "number" };
	}

	set(s: number, r: number, c: number, input: string): void {
		const d = this.data(s);
		while (d.length <= r) d.push([]);
		while (d[r].length <= c) d[r].push(null);
		d[r][c] = coerce(input);
	}

	format(): void { throw new Error("Formatting is kept in .xlsx files only."); }
	insertRow(s: number, at: number): void { this.data(s).splice(at, 0, []); }
	insertCol(s: number, at: number): void { for (const r of this.data(s)) if (r.length > at) r.splice(at, 0, null); }
	deleteRows(s: number, at: number, count: number): void { this.data(s).splice(at, count); }
	deleteCols(s: number, at: number, count: number): void { for (const r of this.data(s)) r.splice(at, count); }
	snapshot(s: number): unknown { return structuredClone(this.data(s)); }
	restore(s: number, snap: unknown): void { this.books[s].data = structuredClone(snap) as Cell[][]; }
	write(): Promise<Uint8Array> { return Promise.resolve(writeBook(this.books, this.ext)); }
}

export async function openGrid(bytes: Uint8Array, ext: string): Promise<Grid> {
	if (ext === "xlsx") {
		const wb = new ExcelJS.Workbook();
		try {
			await wb.xlsx.load(bytes.slice().buffer);
			if (!wb.worksheets.length) wb.addWorksheet("Sheet1");
			return new ExcelGrid(wb);
		} catch {
			// not a file ExcelJS can read (an .xls named .xlsx, say): fall back to values only
		}
	}
	const books = readBook(bytes);
	if (!books.length) books.push({ name: "Sheet1", data: [[]] });
	return new ValueGrid(books, ext);
}
