import { Notice } from "obsidian";
import { type Cell, canWrite, coerce, columnName, readBook, width, writeBook } from "./book.ts";
import { type Ctx, button, stamp, toolbar } from "./ctx.ts";

const MAX_ROWS = 5000;

export function showSheet(c: Ctx): void {
	const sheets = readBook(c.bytes);
	if (!sheets.length) sheets.push({ name: "Sheet1", data: [[]] });
	let current = 0;
	let at: [number, number] = [0, 0];
	let dirty = false;
	const editable = c.edit && canWrite(c.ext);
	const bar = editable ? toolbar(c.body) : undefined;
	const tabs = c.body.createDiv({ cls: "bucket-sort-sheet-tabs" });
	const wrap = c.body.createDiv({ cls: "bucket-sort-table bucket-sort-grid" });
	if (c.edit && !editable) c.body.createDiv({ cls: "bucket-sort-note is-warning", text: `.${c.ext} can be viewed here but not saved. Save as .xlsx in a spreadsheet app to edit it.` });

	const save = async () => {
		try {
			await c.save(writeBook(sheets, c.ext));
			dirty = false;
			c.status(`Saved ${stamp()}`);
		} catch (e) {
			new Notice(`Could not save: ${e instanceof Error ? e.message : String(e)}`);
		}
	};
	const changed = () => { dirty = true; c.status("Unsaved changes"); };

	const draw = () => {
		tabs.empty();
		sheets.forEach((s, i) => {
			const t = tabs.createEl("button", { cls: `bucket-sort-sheet-tab${i === current ? " is-active" : ""}`, text: s.name, attr: { type: "button" } });
			t.addEventListener("click", () => { current = i; at = [0, 0]; draw(); });
		});
		wrap.empty();
		const data = sheets[current].data;
		const cols = Math.max(width(data), 1);
		const rows = Math.max(data.length, 1);
		if (rows > MAX_ROWS) wrap.createDiv({ cls: "bucket-sort-note", text: `Showing ${MAX_ROWS.toLocaleString()} of ${rows.toLocaleString()} rows.` });
		const table = wrap.createEl("table");
		const head = table.createEl("thead").createEl("tr");
		head.createEl("th", { cls: "bucket-sort-rownum" });
		for (let x = 0; x < cols; x++) head.createEl("th", { text: columnName(x) });
		const body = table.createEl("tbody");
		for (let y = 0; y < Math.min(rows, MAX_ROWS); y++) {
			const tr = body.createEl("tr");
			tr.createEl("th", { cls: "bucket-sort-rownum", text: String(y + 1) });
			for (let x = 0; x < cols; x++) {
				const v = data[y]?.[x];
				const td = tr.createEl("td", { text: v === null || v === undefined ? "" : String(v) });
				if (typeof v === "number") td.addClass("is-number");
				if (!editable) continue;
				td.contentEditable = "plaintext-only";
				td.addEventListener("focus", () => { at = [y, x]; });
				td.addEventListener("input", () => {
					at = [y, x];
					while (data.length <= y) data.push([]);
					while (data[y].length <= x) data[y].push(null);
					data[y][x] = coerce(td.textContent ?? "");
					changed();
				});
				td.addEventListener("keydown", (e) => {
					if (e.key === "Enter") { e.preventDefault(); (body.rows[y + 1]?.cells[x + 1] as HTMLElement | undefined)?.focus(); }
					if ((e.metaKey || e.ctrlKey) && e.key === "s") { e.preventDefault(); void save(); }
				});
			}
		}
	};

	if (bar) {
		const edit = (fn: (d: Cell[][]) => void) => { fn(sheets[current].data); changed(); draw(); };
		button(bar, "save", "Save", save, "Save");
		button(bar, "between-horizontal-start", "Add a row below the selected cell", () => edit((d) => d.splice(at[0] + 1, 0, [])), "Add row");
		button(bar, "between-vertical-start", "Add a column after the selected cell", () => edit((d) => d.forEach((r) => { if (r.length > at[1]) r.splice(at[1] + 1, 0, null); })), "Add column");
		button(bar, "rows-3", "Delete the selected row", () => edit((d) => d.splice(at[0], 1)));
		button(bar, "columns-3", "Delete the selected column", () => edit((d) => d.forEach((r) => r.splice(at[1], 1))));
		button(bar, "plus", "Add a sheet", () => { sheets.push({ name: `Sheet${sheets.length + 1}`, data: [[]] }); current = sheets.length - 1; changed(); draw(); });
		bar.createSpan({ cls: "bucket-sort-note", text: "Saving keeps cell values. Formatting, formulas and charts are not kept." });
		c.owner.register(() => { if (dirty) new Notice(`${c.file.name}: unsaved spreadsheet changes were dropped.`); });
	}
	draw();
}
