import { type Component, setIcon } from "obsidian";
import { canWrite, columnName } from "./book.ts";
import { type Ctx, button, dockStatus, group, toolbar, track } from "./ctx.ts";
import { paletteColors } from "./prefs.ts";
import { type Grid, type Pos, type Range, type StylePatch, colorName, moveIn, openGrid, parseTsv, rangeOf, rangeRef, sumCount, toTsv } from "./grid.ts";

const MAX_ROWS = 5000;
const HISTORY = 50;
const SAVE_DELAY = 1000;
/** Empty rows and columns shown past the data in Edit, so there is room to type, as in Sheets. */
const PAD_ROWS = 20;
const PAD_COLS = 8;

const isMod = (e: KeyboardEvent | MouseEvent) => e.metaKey || e.ctrlKey;
const ARROWS: Record<string, Pos> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };

export async function showSheet(c: Ctx): Promise<void> {
	const grid: Grid = await openGrid(c.bytes, c.ext);
	const editable = c.edit && canWrite(c.ext);
	let s = 0;
	let anchor: Pos = [0, 0];
	let head: Pos = [0, 0];
	let dragging = false;
	let editing: { r: number; c: number; td: HTMLTableCellElement } | undefined;
	let undo: unknown[] = [];
	let redo: unknown[] = [];
	let cells: HTMLTableCellElement[][] = [];
	let painted: HTMLElement[] = [];
	let shown = { rows: 0, cols: 0 };

	const saves = editable ? track(c, () => grid.write(), SAVE_DELAY, (clean) => { if (saveButton) saveButton.disabled = clean; }) : undefined;
	const bar = editable ? toolbar(c.body, "Spreadsheet actions") : undefined;
	let saveButton: HTMLButtonElement | undefined;
	if (c.edit && !editable) c.body.createDiv({ cls: "unbox-note is-warning", text: `.${c.ext} can be viewed here but not saved. Save as .xlsx in a spreadsheet app to edit it.` });
	const info = c.body.createDiv({ cls: "unbox-sheet-bar" });
	const refEl = info.createSpan({ cls: "unbox-sheet-ref" });
	const valueEl = info.createSpan({ cls: "unbox-sheet-value" });
	const sumEl = info.createSpan({ cls: "unbox-sheet-sum" });
	const tabs = c.body.createDiv({ cls: "unbox-sheet-tabs" });
	const wrap = c.body.createDiv({ cls: "unbox-table unbox-grid", attr: { tabindex: "0", role: "grid", "aria-label": `${c.file.name}, sheet` } });

	const range = (): Range => rangeOf(anchor, head);
	const span = () => {
		const { rows, cols } = grid.size(s);
		return { rows: Math.max(rows, 1), cols: Math.max(cols, 1) };
	};

	// ---------- changes, with undo ----------

	const remember = () => {
		undo.push(grid.snapshot(s));
		if (undo.length > HISTORY) undo.shift();
		redo = [];
	};
	const changed = () => { saves?.changed(); };
	const change = (fn: () => void, whole = true) => {
		if (!editable) return;
		remember();
		fn();
		changed();
		if (whole) draw(); else refresh(range());
	};
	const step = (from: unknown[], to: unknown[]) => {
		const snap = from.pop();
		if (snap === undefined) return;
		to.push(grid.snapshot(s));
		grid.restore(s, snap);
		changed();
		draw();
	};
	const format = (patch: StylePatch | null) => {
		if (!grid.styled) return;
		change(() => grid.format(s, range(), patch), false);
	};
	const clear = () => change(() => eachCell(range(), (r, col) => grid.set(s, r, col, "")), false);

	// ---------- drawing ----------

	const paintCell = (td: HTMLTableCellElement, r: number, col: number) => {
		const v = grid.view(s, r, col);
		td.setText(v.text);
		td.toggleClass("is-number", v.number);
		td.toggleClass("is-bold", Boolean(v.style?.bold));
		td.toggleClass("is-italic", Boolean(v.style?.italic));
		td.setCssProps({ "--unbox-cell-color": v.style?.color ?? "", "--unbox-cell-fill": v.style?.fill ?? "" });
	};
	const refresh = (g: Range) => eachCell(g, (r, col) => { const td = cells[r]?.[col]; if (td) paintCell(td, r, col); });
	const eachCell = (g: Range, fn: (r: number, c: number) => void) => {
		for (let r = g.r0; r <= g.r1; r++) for (let col = g.c0; col <= g.c1; col++) fn(r, col);
	};

	const paint = () => {
		for (const el of painted) el.removeClass("is-selected", "is-active");
		painted = [];
		const g = range();
		const mark = (el: HTMLElement | undefined, cls: string) => { if (el) { el.addClass(cls); painted.push(el); } };
		for (let r = g.r0; r <= Math.min(g.r1, shown.rows - 1); r++) for (let col = g.c0; col <= Math.min(g.c1, shown.cols - 1); col++) mark(cells[r]?.[col], "is-selected");
		mark(cells[anchor[0]]?.[anchor[1]], "is-active");
		const table = wrap.querySelector("table");
		for (let col = g.c0; col <= Math.min(g.c1, shown.cols - 1); col++) mark(table?.tHead?.rows[0]?.cells[col + 1], "is-selected");
		for (let r = g.r0; r <= Math.min(g.r1, shown.rows - 1); r++) mark(table?.tBodies[0]?.rows[r]?.cells[0], "is-selected");
		cells[head[0]]?.[head[1]]?.scrollIntoView({ block: "nearest", inline: "nearest" });
		describe();
	};

	const describe = () => {
		const g = range();
		refEl.setText(rangeRef(g));
		valueEl.setText(grid.view(s, anchor[0], anchor[1]).input);
		const values: ReturnType<Grid["value"]>[] = [];
		const { rows, cols } = span();
		eachCell({ r0: g.r0, c0: g.c0, r1: Math.min(g.r1, rows - 1), c1: Math.min(g.c1, cols - 1) }, (r, col) => values.push(grid.value(s, r, col)));
		const { sum, count, numbers } = sumCount(values);
		sumEl.setText(count > 1 ? (numbers ? `Sum ${sum.toLocaleString()} · Count ${count}` : `Count ${count}`) : "");
	};

	const draw = () => {
		editing = undefined;
		tabs.empty();
		grid.names().forEach((name, i) => {
			const t = tabs.createEl("button", { cls: `unbox-sheet-tab${i === s ? " is-active" : ""}`, text: name, attr: { type: "button" } });
			t.addEventListener("click", () => {
				if (i === s) return;
				s = i;
				anchor = head = [0, 0];
				undo = []; redo = [];
				draw();
			});
		});
		wrap.empty();
		const { rows, cols } = span();
		shown = { rows: Math.min(editable ? Math.max(rows + 1, PAD_ROWS) : rows, MAX_ROWS), cols: editable ? Math.max(cols + 1, PAD_COLS) : cols };
		if (rows > MAX_ROWS) wrap.createDiv({ cls: "unbox-note", text: `Showing ${MAX_ROWS.toLocaleString()} of ${rows.toLocaleString()} rows.` });
		const table = wrap.createEl("table");
		const headRow = table.createEl("thead").createEl("tr");
		headRow.createEl("th", { cls: "unbox-rownum unbox-corner", attr: { "aria-label": "Select all" } });
		for (let col = 0; col < shown.cols; col++) headRow.createEl("th", { text: columnName(col), attr: { "data-c": String(col) } });
		const body = table.createEl("tbody");
		cells = [];
		for (let r = 0; r < shown.rows; r++) {
			const tr = body.createEl("tr");
			tr.createEl("th", { cls: "unbox-rownum", text: String(r + 1), attr: { "data-r": String(r) } });
			const row: HTMLTableCellElement[] = [];
			for (let col = 0; col < shown.cols; col++) {
				const td = tr.createEl("td", { attr: { "data-r": String(r), "data-c": String(col) } });
				paintCell(td, r, col);
				row.push(td);
			}
			cells.push(row);
		}
		painted = [];
		paint();
	};

	// ---------- editing a cell ----------

	const startEdit = (replace?: string) => {
		if (!editable) return;
		const [r, col] = anchor;
		const td = cells[r]?.[col];
		if (!td) return;
		head = anchor;
		paint();
		remember();
		editing = { r, c: col, td };
		td.addClass("is-editing");
		td.contentEditable = "plaintext-only";
		td.setText(replace ?? grid.view(s, r, col).input);
		if (replace !== undefined) { grid.set(s, r, col, replace); changed(); }
		td.focus();
		const sel = activeWindow.getSelection();
		sel?.selectAllChildren(td);
		sel?.collapseToEnd();
	};
	const endEdit = (keep: boolean) => {
		const e = editing;
		if (!e) return;
		editing = undefined;
		e.td.removeClass("is-editing");
		e.td.contentEditable = "false";
		if (!keep) {
			const snap = undo.pop();
			if (snap !== undefined) { grid.restore(s, snap); changed(); }
		}
		const { rows, cols } = span();
		if (e.r >= shown.rows - 1 || e.c >= shown.cols - 1 || rows > shown.rows || cols > shown.cols) draw();
		else { paintCell(e.td, e.r, e.c); describe(); }
		wrap.focus({ preventScroll: true });
	};

	// ---------- selection ----------

	const posOf = (el: EventTarget | null): Pos | undefined => {
		const td = el instanceof HTMLElement ? el.closest("td") : null;
		return td?.dataset.r === undefined ? undefined : [Number(td.dataset.r), Number(td.dataset.c)];
	};
	const select = (a: Pos, h: Pos) => { anchor = a; head = h; paint(); };
	const moveBy = (dr: number, dc: number, extend: boolean) => {
		const { rows, cols } = span();
		const next = moveIn(extend ? head : anchor, dr, dc, editable ? Math.max(rows, shown.rows - 1) : rows - 1, editable ? Math.max(cols, shown.cols - 1) : cols - 1);
		if (extend) select(anchor, next); else select(next, next);
		if (next[0] >= shown.rows - 1 || next[1] >= shown.cols - 1) { if (editable) draw(); }
	};

	c.owner.registerDomEvent(wrap, "mousedown", (e) => {
		if (e.button !== 0) return;
		const target = e.target as HTMLElement;
		if (editing && editing.td.contains(target)) return;
		if (editing) endEdit(true);
		const th = target.closest("th");
		const { rows, cols } = span();
		const lastRow = Math.max(rows, shown.rows) - 1;
		const lastCol = Math.max(cols, shown.cols) - 1;
		if (th?.hasClass("unbox-corner")) { e.preventDefault(); select([0, 0], [lastRow, lastCol]); wrap.focus(); return; }
		if (th?.dataset.c !== undefined) { e.preventDefault(); const col = Number(th.dataset.c); select(e.shiftKey ? [0, anchor[1]] : [0, col], [lastRow, col]); wrap.focus(); return; }
		if (th?.dataset.r !== undefined) { e.preventDefault(); const r = Number(th.dataset.r); select(e.shiftKey ? [anchor[0], 0] : [r, 0], [r, lastCol]); wrap.focus(); return; }
		const p = posOf(target);
		if (!p) return;
		e.preventDefault();
		wrap.focus({ preventScroll: true });
		if (e.shiftKey) select(anchor, p); else select(p, p);
		dragging = true;
	});
	c.owner.registerDomEvent(wrap, "mouseover", (e) => {
		if (!dragging) return;
		const p = posOf(e.target);
		if (p && (p[0] !== head[0] || p[1] !== head[1])) select(anchor, p);
	});
	c.owner.registerDomEvent(activeDocument, "mouseup", () => { dragging = false; });
	c.owner.registerDomEvent(wrap, "dblclick", (e) => { if (posOf(e.target) && !editing) startEdit(); });

	c.owner.registerDomEvent(wrap, "keydown", (e) => {
		if (editing) {
			if (e.key === "Escape") { e.preventDefault(); endEdit(false); }
			else if (e.key === "Enter" && !e.altKey) { e.preventDefault(); endEdit(true); moveBy(e.shiftKey ? -1 : 1, 0, false); }
			else if (e.key === "Tab") { e.preventDefault(); endEdit(true); moveBy(0, e.shiftKey ? -1 : 1, false); }
			return;
		}
		const k = e.key.toLowerCase();
		if (ARROWS[e.key]) { e.preventDefault(); moveBy(ARROWS[e.key][0], ARROWS[e.key][1], e.shiftKey); return; }
		if (e.key === "Tab") { e.preventDefault(); moveBy(0, e.shiftKey ? -1 : 1, false); return; }
		if (e.key === "Escape") { select(anchor, anchor); return; }
		if (isMod(e) && k === "a") { e.preventDefault(); const { rows, cols } = span(); select([0, 0], [rows - 1, cols - 1]); return; }
		if (!editable) return;
		if (e.key === "Enter" || e.key === "F2") { e.preventDefault(); startEdit(); return; }
		if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); clear(); return; }
		if (isMod(e) && k === "z") { e.preventDefault(); if (e.shiftKey) step(redo, undo); else step(undo, redo); return; }
		if (isMod(e) && k === "y") { e.preventDefault(); step(redo, undo); return; }
		if (isMod(e) && k === "b") { e.preventDefault(); format({ bold: !grid.view(s, anchor[0], anchor[1]).style?.bold }); return; }
		if (isMod(e) && k === "i") { e.preventDefault(); format({ italic: !grid.view(s, anchor[0], anchor[1]).style?.italic }); return; }
		if (e.key.length === 1 && !isMod(e) && !e.altKey) { e.preventDefault(); startEdit(e.key); }
	});
	c.owner.registerDomEvent(wrap, "input", () => {
		if (!editing) return;
		grid.set(s, editing.r, editing.c, editing.td.textContent ?? "");
		changed();
	});
	c.owner.registerDomEvent(wrap, "focusout", (e) => {
		if (editing && e.target === editing.td && !wrap.contains(e.relatedTarget as Node | null)) endEdit(true);
	});

	// ---------- clipboard ----------

	const selectedText = () => {
		const g = range();
		const { rows, cols } = span();
		const out: string[][] = [];
		for (let r = g.r0; r <= Math.min(g.r1, rows - 1); r++) {
			const row: string[] = [];
			for (let col = g.c0; col <= Math.min(g.c1, cols - 1); col++) row.push(grid.view(s, r, col).text);
			out.push(row);
		}
		return toTsv(out);
	};
	c.owner.registerDomEvent(wrap, "copy", (e) => {
		if (editing) return;
		e.preventDefault();
		e.clipboardData?.setData("text/plain", selectedText());
	});
	c.owner.registerDomEvent(wrap, "cut", (e) => {
		if (editing) return;
		e.preventDefault();
		e.clipboardData?.setData("text/plain", selectedText());
		clear();
	});
	c.owner.registerDomEvent(wrap, "paste", (e) => {
		if (editing || !editable) return;
		e.preventDefault();
		const rows = parseTsv(e.clipboardData?.getData("text/plain") ?? "");
		if (!rows.length) return;
		const g = range();
		const one = rows.length === 1 && rows[0].length === 1;
		change(() => {
			// one value pasted over a range fills it, as in Sheets and Excel
			if (one) eachCell(g, (r, col) => grid.set(s, r, col, rows[0][0]));
			else rows.forEach((row, dr) => row.forEach((v, dc) => grid.set(s, g.r0 + dr, g.c0 + dc, v)));
		});
		if (!one) select([g.r0, g.c0], [g.r0 + rows.length - 1, g.c0 + Math.max(...rows.map((r) => r.length)) - 1]);
	});

	// ---------- toolbar: history, formatting, insert, delete, then status and Save ----------

	if (bar) {
		saveButton = button(bar, "save", "Save (Ctrl/Cmd+S)", () => saves?.save(), { text: "Save", cta: true });
		saveButton.disabled = true;
		const history = group(bar);
		button(history, "undo-2", "Undo (Ctrl/Cmd+Z)", () => step(undo, redo));
		button(history, "redo-2", "Redo (Ctrl/Cmd+Shift+Z)", () => step(redo, undo));

		const fmt = group(bar);
		const why = grid.styled ? "" : ` (needs .xlsx: .${c.ext} keeps values only)`;
		const fmtButtons = [
			button(fmt, "bold", `Bold (Ctrl/Cmd+B)${why}`, () => format({ bold: !grid.view(s, anchor[0], anchor[1]).style?.bold })),
			button(fmt, "italic", `Italic (Ctrl/Cmd+I)${why}`, () => format({ italic: !grid.view(s, anchor[0], anchor[1]).style?.italic })),
			colorButton(c.owner, fmt, "baseline", `Text color${why}`, "#d14343", (color) => format({ color })),
			colorButton(c.owner, fmt, "paint-bucket", `Fill color${why}`, "#ffeeb3", (fill) => format({ fill })),
			button(fmt, "remove-formatting", `Clear formatting${why}`, () => format(null)),
		];
		if (!grid.styled) for (const b of fmtButtons) b.disabled = true;

		const add = group(bar);
		button(add, "between-horizontal-start", "Insert row below", () => change(() => grid.insertRow(s, range().r1 + 1)));
		button(add, "between-vertical-start", "Insert column to the right", () => change(() => grid.insertCol(s, range().c1 + 1)));
		button(add, "file-plus-2", "Add sheet", () => { s = grid.addSheet(); anchor = head = [0, 0]; undo = []; redo = []; changed(); draw(); });
		const remove = group(bar);
		button(remove, "rows-3", "Delete selected rows", () => change(() => { const g = range(); grid.deleteRows(s, g.r0, g.r1 - g.r0 + 1); }), { warning: true });
		button(remove, "columns-3", "Delete selected columns", () => change(() => { const g = range(); grid.deleteCols(s, g.c0, g.c1 - g.c0 + 1); }), { warning: true });
		if (!grid.styled) bar.createSpan({ cls: "unbox-tag unbox-info", text: "Values only", attr: { "aria-label": `.${c.ext} saves cell values. Save as .xlsx in a spreadsheet app to keep formatting and formulas.`, tabindex: "0" } });
		dockStatus(c, bar);
	}
	if (editable) c.keys = {
		b: () => format({ bold: !grid.view(s, anchor[0], anchor[1]).style?.bold }),
		i: () => format({ italic: !grid.view(s, anchor[0], anchor[1]).style?.italic }),
	};
	draw();
}

const BASIC_COLORS: [string, string][] = [
	["Black", "#000000"], ["Gray", "#7a7a7a"], ["Red", "#d14343"], ["Orange", "#e8890c"],
	["Yellow", "#f2c200"], ["Green", "#3c9a4a"], ["Blue", "#2f6fd1"], ["Purple", "#8a4bd1"],
];

/**
 * A toolbar button that opens a small swatch popover (basic colors, the unbox palette, a custom
 * pick and None). The bar under the icon shows the last color; None ("") removes it.
 */
function colorButton(owner: Component, parent: HTMLElement, icon: string, label: string, initial: string, pick: (hex: string) => void): HTMLButtonElement {
	let current = initial;
	let pop: HTMLElement | undefined;
	const input = parent.createEl("input", { cls: "unbox-color-input", type: "color", attr: { tabindex: "-1", "aria-hidden": "true" } });
	input.value = initial;
	const swatch = createSpan({ cls: "unbox-color-bar" });
	const use = (hex: string) => {
		if (hex) { current = hex; input.value = hex; swatch.setCssProps({ "--unbox-swatch": hex }); }
		close();
		pick(hex);
	};
	input.addEventListener("change", () => use(input.value));
	const close = () => { pop?.remove(); pop = undefined; b.setAttribute("aria-expanded", "false"); };
	const outside = (e: PointerEvent) => { if (pop && !pop.contains(e.target as Node) && !b.contains(e.target as Node)) close(); };
	const open = () => {
		pop = activeDocument.body.createDiv({ cls: "unbox-color-pop", attr: { role: "dialog", "aria-label": label } });
		pop.createDiv({ cls: "unbox-color-title", text: label.replace(/ \(.*$/, "") });
		const row = (colors: [string, string][]) => {
			const grid = pop?.createDiv({ cls: "unbox-color-grid" });
			for (const [name, hex] of colors) {
				const s = grid?.createEl("button", { cls: "unbox-swatch-button", attr: { type: "button", "aria-label": name, title: name, "aria-pressed": String(hex === current) } });
				s?.setCssProps({ "--unbox-swatch": hex });
				s?.addEventListener("click", () => use(hex));
			}
		};
		row(BASIC_COLORS);
		row(paletteColors().map((hex) => [colorName(hex), hex]));
		const foot = pop.createDiv({ cls: "unbox-color-foot" });
		const action = (iconName: string, text: string, run: () => void) => {
			const a = foot.createEl("button", { cls: "unbox-color-action", attr: { type: "button" } });
			setIcon(a.createSpan({ attr: { "aria-hidden": "true" } }), iconName);
			a.createSpan({ text });
			a.addEventListener("click", run);
		};
		action("pipette", "Custom", () => { close(); input.click(); });
		action("ban", "None", () => use(""));
		pop.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); close(); b.focus(); } });
		const r = b.getBoundingClientRect();
		const w = activeWindow.innerWidth;
		pop.setCssProps({ "--unbox-pop-x": `${Math.min(r.left, w - 240)}px`, "--unbox-pop-y": `${r.bottom + 4}px` });
		b.setAttribute("aria-expanded", "true");
		(pop.querySelector<HTMLElement>("[aria-pressed=true]") ?? pop.querySelector<HTMLElement>("button"))?.focus();
	};
	const b = button(parent, icon, label, () => (pop ? close() : open()));
	b.setAttribute("aria-haspopup", "dialog");
	b.addClass("unbox-color-button");
	b.appendChild(swatch);
	swatch.setCssProps({ "--unbox-swatch": initial });
	owner.registerDomEvent(activeDocument, "pointerdown", outside, { capture: true });
	owner.register(close);
	return b;
}
