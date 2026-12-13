import { type App, Modal, Notice, Setting } from "obsidian";
import { type Ctx, button, colorButton, dockStatus, group, toolbar, track } from "./ctx.ts";
import * as D from "./dxf.ts";

type Tool = "select" | "line" | "rect" | "circle" | "text";
type Pt = [number, number];
type ViewBox = { x: number; y: number; w: number; h: number };
type Drag = { kind: "pan"; x: number; y: number; vb: ViewBox } | { kind: "move"; i: number; from: Pt; el: SVGElement; base: string; by: Pt };

const SAVE_DELAY = 600;
const HISTORY = 50;
/** Lines in a drawing past which undo keeps fewer steps: each step holds a copy of the line list. */
const HUGE = 500_000;
const UNITS: Record<number, string> = { 1: " in", 2: " ft", 4: " mm", 5: " cm", 6: " m" };
const HIT_OFFSETS = [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4], [3, 3], [-3, -3], [3, -3], [-3, 3]];

/** Tool, icon, name, key, then the hint before the first click and after it. */
const TOOLS: [Tool, string, string, string, string, string][] = [
	["select", "mouse-pointer-2", "Select", "V", "Click a shape to select it. Drag it to move, Delete to remove.", ""],
	["line", "slash", "Line", "L", "Click the start point.", "Click the next point. Esc stops, Shift keeps it straight."],
	["rect", "square", "Rectangle", "R", "Click a corner.", "Click the opposite corner."],
	["circle", "circle", "Circle", "C", "Click the center.", "Click a point on the circle."],
	["text", "type", "Text", "T", "Click where the text starts.", ""],
];

const SWATCHES: [string, number][][] = [
	[["Black or white", 7], ["Red", 1], ["Orange", 30], ["Yellow", 2], ["Green", 3], ["Cyan", 4], ["Blue", 5], ["Magenta", 6]],
	[["Dark gray", 8], ["Light gray", 9], ["Dark red", 14], ["Brown", 34], ["Olive", 54], ["Dark green", 94], ["Navy", 154], ["Plum", 214]],
];
const swatchHex = (aci: number) => (aci === 7 ? "#000000" : D.aciHex(aci));
const SWATCH_ROWS = SWATCHES.map((row) => row.map(([name, aci]): [string, string] => [name, swatchHex(aci)]));
const ACI_BY_HEX = new Map<string, number>(SWATCHES.flat().map(([, aci]) => [swatchHex(aci), aci]));

const ortho = (from: Pt, to: Pt, on: boolean): Pt => {
	if (!on) return to;
	return Math.abs(to[0] - from[0]) > Math.abs(to[1] - from[1]) ? [to[0], from[1]] : [from[0], to[1]];
};

/** The first baseline of a text block, measured down from its anchor, for each vertical alignment. */
function firstBaseline(s: Extract<D.Shape, { kind: "text" }>, lines: number): number {
	const block = (lines - 1) * ((s.h * 5) / 3);
	return { top: s.h, middle: s.h / 2 - block / 2, bottom: -block - 0.2 * s.h, baseline: 0 }[s.base];
}

class TextPrompt extends Modal {
	private readonly heading: string;
	private readonly value: string;
	private readonly done: (text: string) => void;
	constructor(app: App, heading: string, value: string, done: (text: string) => void) {
		super(app);
		this.heading = heading;
		this.value = value;
		this.done = done;
	}

	onOpen(): void {
		this.setTitle(this.heading);
		let text = this.value;
		const submit = () => {
			this.close();
			if (text.trim()) this.done(text);
		};
		new Setting(this.contentEl).setName("Text").addText((t) => {
			t.setValue(text).onChange((v) => { text = v; });
			t.inputEl.addEventListener("keydown", (e) => {
				if (e.key !== "Enter") return;
				e.preventDefault();
				submit();
			});
			window.setTimeout(() => t.inputEl.select(), 0);
		});
		new Setting(this.contentEl).addButton((b) => b.setButtonText("Done").setCta().onClick(submit));
	}
}

/** A DXF drawing: pan and zoom, layers to show or hide, and in Edit mode drawing tools that save into the file. */
export function showCad(c: Ctx): void {
	new CadView(c).show();
}

class CadView {
	private d: D.Dxf;
	private readonly c: Ctx;
	private readonly edit: boolean;
	private readonly uid = `unbox-cad-${Math.random().toString(36).slice(2, 8)}`;
	private readonly undo: string[][] = [];
	private redo: string[][] = [];
	private tool: Tool = "select";
	private sel: number | undefined;
	private pts: Pt[] = [];
	private aci: number | undefined;
	private layer: string;
	private readonly hidden = new Set<string>();
	private dark = activeDocument.body.hasClass("theme-dark");
	private vb: ViewBox = { x: 0, y: 0, w: 1, h: 1 };
	private fitted = false;
	private size = { w: 0, h: 0 };
	private shown = 0;
	private readonly skipped = new Map<string, number>();
	private readonly blockIds = new Map<string, string>();
	private drag: Drag | undefined;

	private readonly saves;
	private saveButton: HTMLButtonElement | undefined;
	private deleteButton: HTMLButtonElement | undefined;
	private layerSelect: HTMLSelectElement | undefined;
	private readonly toolButtons = new Map<Tool, HTMLButtonElement>();
	private readonly stage: HTMLElement;
	private readonly svg: SVGSVGElement;
	private readonly defs: SVGElement;
	private readonly shapesG: SVGGElement;
	// solid fills (hatches, solids) go under the linework so they never hide it
	private readonly fillsG: SVGGElement;
	private readonly linesG: SVGGElement;
	private readonly overlay: SVGGElement;
	private readonly infoText: HTMLElement;
	private readonly coords: HTMLElement;

	constructor(c: Ctx) {
		this.c = c;
		this.edit = c.edit;
		this.d = D.parseDxf(D.bytesToRaw(c.bytes));
		const current = D.headerValue(this.d, "$CLAYER") ?? "0";
		this.layer = this.d.layers.has(current) ? current : (this.d.layers.keys().next().value ?? "0");
		this.saves = this.edit ? track(c, async () => D.rawToBytes(D.dxfText(this.d)), SAVE_DELAY, (clean) => { if (this.saveButton) this.saveButton.disabled = clean; }) : undefined;
		const bar = this.edit ? toolbar(c.body, "Drawing actions") : undefined;

		this.stage = c.body.createDiv({ cls: "unbox-stage unbox-cad-stage", attr: { tabindex: "0", role: this.edit ? "application" : "img", "aria-roledescription": "drawing" } });
		this.svg = this.stage.createSvg("svg", { cls: "unbox-cad", attr: { preserveAspectRatio: "xMidYMid meet" } });
		this.defs = this.svg.createSvg("defs");
		const world = this.svg.createSvg("g", { attr: { transform: "scale(1 -1)" } });
		this.shapesG = world.createSvg("g", { cls: "unbox-cad-shapes" });
		this.fillsG = this.shapesG.createSvg("g");
		this.linesG = this.shapesG.createSvg("g");
		this.overlay = world.createSvg("g", { cls: "unbox-cad-overlay" });
		const info = c.body.createDiv({ cls: "unbox-note unbox-cad-info" });
		info.toggleClass("is-edit", this.edit);
		// the info line names the drawing for screen readers (an aria-label would also show as a hover tooltip)
		this.infoText = info.createSpan({ attr: { "aria-live": "polite", id: `${this.uid}-info` } });
		this.stage.setAttribute("aria-labelledby", this.infoText.id);
		this.coords = info.createSpan({ cls: "unbox-cad-coords" });

		if (bar) this.buildToolbar(bar);
		this.buildLayers(c.body.createEl("details", { cls: "unbox-details unbox-cad-layers" }));
		this.bindEvents();
		c.retheme = () => {
			this.dark = activeDocument.body.hasClass("theme-dark");
			this.draw();
		};
	}

	show(): void {
		this.draw();
		this.fit();
	}

	private name(raw: string): string {
		return D.displayText(this.d, raw);
	}

	// ---------- drawing ----------

	private visible(layer: string): boolean {
		return (this.d.layers.get(layer)?.on ?? true) && !this.hidden.has(layer);
	}

	/**
	 * Shapes inside a block are drawn by <use>, whose copies don't match this view's CSS: they carry
	 * their look as attributes, and color 7 becomes the INSERT's color (theirs is set by CSS).
	 */
	private ink(color: D.Color, inBlock: boolean): string {
		if (color === "block" || (color === "fg" && inBlock)) return "currentColor";
		return color === "fg" ? color : D.legible(color, this.dark);
	}

	private drawShape(parent: SVGElement, s: D.Shape, color: D.Color, inBlock = false): SVGElement | undefined {
		const ink = this.ink(color, inBlock);
		let el: SVGElement | undefined;
		if (s.kind === "path") el = this.pathEl(parent, s, ink);
		else if (s.kind === "text") el = this.textEl(parent, s, ink);
		else el = this.useEl(parent, s, color);
		if (el && s.mirror) el.setAttribute("transform", `scale(-1 1) ${el.getAttribute("transform") ?? ""}`);
		return el;
	}

	private pathEl(parent: SVGElement, s: Extract<D.Shape, { kind: "path" }>, ink: string): SVGElement {
		const el = parent.createSvg("path", { attr: { d: s.d, "stroke-width": s.point ? 3 : 1, "vector-effect": "non-scaling-stroke", "stroke-linecap": "round", "stroke-linejoin": "round", fill: "none" } });
		if (s.fill === "pattern") el.setAttribute("fill-opacity", "0.18");
		if (ink === "fg") {
			el.addClass("is-fg");
			if (s.fill) el.addClass("is-filled");
			return el;
		}
		el.setAttribute("stroke", ink);
		if (s.fill) el.setAttribute("fill", ink);
		return el;
	}

	private textEl(parent: SVGElement, s: Extract<D.Shape, { kind: "text" }>, ink: string): SVGElement {
		const lines = s.text.split("\n");
		const lead = (s.h * 5) / 3;
		const first = firstBaseline(s, lines.length);
		const el = parent.createSvg("text", { attr: { transform: `translate(${s.x} ${s.y}) scale(1 -1) rotate(${-s.rot})`, "font-size": s.h, "text-anchor": s.anchor } });
		lines.forEach((text, k) => { el.createSvg("tspan", { attr: { x: 0, y: first + k * lead } }).textContent = text; });
		if (ink === "fg") el.addClass("is-fg");
		else el.setAttribute("fill", ink);
		return el;
	}

	private useEl(parent: SVGElement, s: Extract<D.Shape, { kind: "block" }>, color: D.Color): SVGElement | undefined {
		const id = this.blockIds.get(s.name);
		if (!id) return undefined;
		const el = parent.createSvg("use", { attr: { href: `#${id}`, transform: `translate(${s.x} ${s.y}) rotate(${s.rot}) scale(${s.sx} ${s.sy})` } });
		if (color === "fg") el.addClass("is-fg-color");
		else if (color !== "block") el.setAttribute("color", D.legible(color, this.dark));
		return el;
	}

	private want(block: string): void {
		const b = this.d.blocks.get(block);
		if (!b || this.blockIds.has(block)) return;
		this.blockIds.set(block, `${this.uid}-${this.blockIds.size}`);
		for (const s of b.ents.flatMap((e) => D.shapesOf(this.d, e) ?? [])) {
			if (s.kind === "block") this.want(s.name);
		}
	}

	private drawBlocks(): void {
		for (const [blockName, id] of this.blockIds) {
			const b = this.d.blocks.get(blockName);
			if (!b) continue;
			const g = this.defs.createSvg("g", { attr: { id, transform: `translate(${-b.base[0]} ${-b.base[1]})` } });
			for (const e of b.ents.filter((x) => x.layer === "0" || this.visible(x.layer))) {
				const color = D.colorOf(this.d, e, e.layer, true);
				for (const s of D.shapesOf(this.d, e) ?? []) this.drawShape(g, s, color, true);
			}
		}
	}

	private drawEnt(e: D.Ent, i: number, s: D.Shape[]): void {
		const color = D.colorOf(this.d, e, e.layer, false);
		const layerG = s.every((x) => x.kind === "path" && x.fill) ? this.fillsG : this.linesG;
		const target = s.length > 1 ? layerG.createSvg("g") : layerG;
		const first = s.map((x) => this.drawShape(target, x, color))[0];
		const el = s.length > 1 ? target : first;
		if (!el) return;
		el.dataset.i = String(i);
		this.shown++;
	}

	private draw(): void {
		for (const g of [this.defs, this.fillsG, this.linesG, this.overlay]) g.empty();
		this.blockIds.clear();
		this.skipped.clear();
		this.shown = 0;
		const model = this.d.ents.map((e, i) => ({ e, i, s: D.inModel(e) ? D.shapesOf(this.d, e) : [] }));
		for (const x of model.flatMap((m) => m.s ?? [])) {
			if (x.kind === "block") this.want(x.name);
		}
		this.drawBlocks();
		for (const { e, i, s } of model) {
			if (!s) this.skipped.set(e.type, (this.skipped.get(e.type) ?? 0) + 1);
			else if (s.length && this.visible(e.layer)) this.drawEnt(e, i, s);
		}
		this.mark(this.sel);
		this.describe();
	}

	private mark(i: number | undefined): void {
		this.shapesG.querySelector(".is-selected")?.removeClass("is-selected");
		if (i !== undefined) this.shapesG.querySelector(`[data-i="${i}"]`)?.addClass("is-selected");
	}

	// ---------- view: pan, zoom, fit ----------

	private setViewBox(): void {
		this.svg.setAttribute("viewBox", `${this.vb.x} ${this.vb.y} ${this.vb.w} ${this.vb.h}`);
	}

	private fit(): void {
		const b = this.shapesG.getBBox();
		if (!this.stage.clientWidth || (!b.width && !b.height)) return;
		this.size = { w: b.width, h: b.height };
		const pad = Math.max(b.width, b.height) * 0.05 || 1;
		this.vb = { x: b.x - pad, y: -(b.y + b.height) - pad, w: b.width + 2 * pad, h: b.height + 2 * pad };
		this.setViewBox();
		this.fitted = true;
		this.describe();
	}

	private toRoot(ev: { clientX: number; clientY: number }): DOMPoint {
		const m = this.svg.getScreenCTM();
		return m ? new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m.inverse()) : new DOMPoint();
	}

	/** The point under the pointer, rounded to what one screen pixel covers at this zoom (so 1400, not 1400.00005). */
	private toWorld(ev: { clientX: number; clientY: number }): Pt {
		const p = this.toRoot(ev);
		const px = this.vb.w / (this.stage.clientWidth || 1);
		const step = 10 ** Math.floor(Math.log10(px || 1));
		const round = (v: number) => Math.round(v / step) * step;
		return [round(p.x), round(-p.y)];
	}

	private zoom(ev: WheelEvent): void {
		ev.preventDefault();
		const p = this.toRoot(ev);
		const k = Math.exp(ev.deltaY * (ev.ctrlKey ? 0.01 : 0.0015));
		const vb = this.vb;
		this.vb = { x: p.x - (p.x - vb.x) * k, y: p.y - (p.y - vb.y) * k, w: vb.w * k, h: vb.h * k };
		this.setViewBox();
	}

	// ---------- edits ----------

	private change(fn: (x: D.Dxf) => D.Dxf): void {
		let next: D.Dxf;
		try {
			next = fn(this.d);
		} catch (e) {
			new Notice(`Could not change the drawing: ${e instanceof Error ? e.message : String(e)}`);
			return;
		}
		this.undo.push(this.d.lines);
		if (this.undo.length > (this.d.lines.length > HUGE ? 5 : HISTORY)) this.undo.shift();
		this.redo = [];
		this.d = next;
		this.saves?.changed();
		this.draw();
	}

	private step(back: boolean): void {
		const [from, to] = back ? [this.undo, this.redo] : [this.redo, this.undo];
		const lines = from.pop();
		if (!lines) return;
		to.push(this.d.lines);
		this.d = D.withLines(this.d, lines);
		this.select(undefined);
		this.saves?.changed();
		this.draw();
	}

	private select(i: number | undefined): void {
		this.sel = i;
		this.mark(i);
		if (this.deleteButton) this.deleteButton.disabled = i === undefined;
		const layer = i === undefined ? undefined : this.d.ents[i].layer;
		if (layer !== undefined && this.layerSelect && this.d.layers.has(layer)) this.layerSelect.value = layer;
		this.describe();
	}

	private removeSelected(): void {
		const i = this.sel;
		if (i === undefined) return;
		this.select(undefined);
		this.change((x) => D.removeEnt(x, i));
	}

	private textHeight(): number {
		const hs = this.d.ents.filter((e) => e.type === "TEXT" || e.type === "MTEXT").map((e) => D.num(e, 40)).filter((h) => h > 0).sort((a, b) => a - b);
		return hs.length ? hs[Math.floor(hs.length / 2)] : this.vb.h / 30;
	}

	private add(n: D.NewEnt): void {
		this.change((x) => D.addEnt(x, n, this.layer, this.aci));
	}

	private setTool(t: Tool): void {
		this.tool = t;
		this.clearPoints();
		if (t !== "select") this.select(undefined);
		for (const [k, b] of this.toolButtons) b.setAttribute("aria-pressed", String(k === t));
		this.stage.toggleClass("is-drawing", t !== "select");
		this.describe();
	}

	private clearPoints(): void {
		this.pts = [];
		this.overlay.empty();
		this.describe();
	}

	private describe(): void {
		this.infoText.setText(this.edit ? this.editHint() : this.summary());
	}

	private editHint(): string {
		const e = this.sel === undefined ? undefined : this.d.ents[this.sel];
		if (e) return `${e.type} on layer ${this.name(e.layer)}.${D.movable(e) ? " Drag to move." : ""} Delete removes it.`;
		const [, , , , first, then] = TOOLS.find((t) => t[0] === this.tool) ?? TOOLS[0];
		return this.pts.length && then ? then : first;
	}

	private summary(): string {
		const parts = [`${this.shown.toLocaleString()} shapes`];
		const units = UNITS[Number(D.headerValue(this.d, "$INSUNITS"))] ?? "";
		if (this.size.w || this.size.h) parts.push(`${+this.size.w.toPrecision(4)} × ${+this.size.h.toPrecision(4)}${units}`);
		const notDrawn = [...this.skipped].map(([t, n]) => `${n} ${t}`).join(", ");
		if (notDrawn) parts.push(`not drawn: ${notDrawn}`);
		parts.push("drag to pan, scroll to zoom, double-click to fit");
		return parts.join(" · ");
	}

	// ---------- pointer and keys ----------

	private hit(ev: MouseEvent): number | undefined {
		for (const [dx, dy] of HIT_OFFSETS) {
			const els = this.stage.doc.elementsFromPoint(ev.clientX + dx, ev.clientY + dy).filter((el) => this.shapesG.contains(el));
			const i = els.map((el) => el.closest<SVGElement>("[data-i]")?.dataset.i).find((x) => x !== undefined);
			if (i !== undefined) return Number(i);
		}
		return undefined;
	}

	private click(p: Pt): void {
		if (this.tool === "text") {
			new TextPrompt(this.c.app, "Add text", "", (text) => this.add({ type: "text", at: p, h: this.textHeight(), text })).open();
			return;
		}
		const a = this.pts[0];
		if (!a) {
			this.pts = [p];
			this.describe();
			return;
		}
		if (this.tool === "line") this.add({ type: "line", a, b: p });
		else if (this.tool === "rect") this.add({ type: "rect", a, b: p });
		else if (this.tool === "circle") this.add({ type: "circle", c: a, r: Math.hypot(p[0] - a[0], p[1] - a[1]) });
		this.pts = this.tool === "line" ? [p] : [];
		this.describe();
	}

	private preview(p: Pt): void {
		this.overlay.empty();
		const a = this.pts[0];
		if (!a) return;
		let d = D.circlePath(a[0], a[1], Math.hypot(p[0] - a[0], p[1] - a[1]));
		if (this.tool === "line") d = `M${a[0]} ${a[1]}L${p[0]} ${p[1]}`;
		else if (this.tool === "rect") d = `M${a[0]} ${a[1]}H${p[0]}V${p[1]}H${a[0]}Z`;
		this.overlay.createSvg("path", { attr: { d } });
	}

	private startPan(ev: PointerEvent): void {
		ev.preventDefault();
		this.drag = { kind: "pan", x: ev.clientX, y: ev.clientY, vb: { ...this.vb } };
		this.stage.addClass("is-panning");
		this.stage.setPointerCapture(ev.pointerId);
	}

	private pick(ev: PointerEvent): void {
		const i = this.hit(ev);
		this.select(i);
		if (i === undefined) {
			this.startPan(ev);
			return;
		}
		const el = this.shapesG.querySelector<SVGElement>(`[data-i="${i}"]`);
		if (!el || !D.movable(this.d.ents[i])) return;
		this.drag = { kind: "move", i, from: this.toWorld(ev), el, base: el.getAttribute("transform") ?? "", by: [0, 0] };
		this.stage.setPointerCapture(ev.pointerId);
	}

	private onPointerDown(ev: PointerEvent): void {
		this.stage.focus();
		if (ev.button === 1 || (ev.button === 0 && !this.edit)) this.startPan(ev);
		else if (!this.edit) return;
		else if (ev.button === 2) this.clearPoints();
		else if (ev.button !== 0) return;
		else if (this.tool === "select") this.pick(ev);
		else {
			const from = this.pts[0];
			const p = this.toWorld(ev);
			this.click(from ? ortho(from, p, ev.shiftKey && this.tool === "line") : p);
		}
	}

	private onPointerMove(ev: PointerEvent): void {
		const p = this.toWorld(ev);
		if (this.edit) this.coords.setText(`X ${+p[0].toFixed(2)}  Y ${+p[1].toFixed(2)}`);
		const drag = this.drag;
		if (drag?.kind === "pan") {
			const m = this.svg.getScreenCTM();
			if (!m) return;
			this.vb = { ...drag.vb, x: drag.vb.x - (ev.clientX - drag.x) / m.a, y: drag.vb.y - (ev.clientY - drag.y) / m.d };
			this.setViewBox();
		} else if (drag?.kind === "move") {
			const to = ortho(drag.from, p, ev.shiftKey);
			drag.by = [to[0] - drag.from[0], to[1] - drag.from[1]];
			drag.el.setAttribute("transform", `translate(${drag.by[0]} ${drag.by[1]}) ${drag.base}`);
		} else if (this.edit && this.pts[0]) this.preview(ortho(this.pts[0], p, ev.shiftKey && this.tool === "line"));
	}

	private endDrag(): void {
		this.stage.removeClass("is-panning");
		const done = this.drag;
		this.drag = undefined;
		if (done?.kind !== "move" || !(done.by[0] || done.by[1])) return;
		this.change((x) => D.moveEnt(x, done.i, done.by[0], done.by[1]));
	}

	private onDoubleClick(ev: MouseEvent): void {
		const i = this.edit && this.tool === "select" ? this.hit(ev) : undefined;
		const e = i === undefined ? undefined : this.d.ents[i];
		if (i === undefined || !e || (e.type !== "TEXT" && e.type !== "MTEXT")) {
			if (!this.edit || this.tool === "select") this.fit();
			return;
		}
		const shape = D.shapesOf(this.d, e)?.[0];
		const current = shape?.kind === "text" ? shape.text : "";
		new TextPrompt(this.c.app, "Edit text", current, (text) => this.change((x) => D.setText(x, i, text))).open();
	}

	private escape(): void {
		if (this.pts.length) this.clearPoints();
		else if (this.tool === "select") this.select(undefined);
		else this.setTool("select");
	}

	private onKey(ev: KeyboardEvent): void {
		const key = ev.key.toLowerCase();
		const mod = ev.metaKey || ev.ctrlKey;
		if (mod && key === "z" && this.edit) {
			ev.preventDefault();
			this.step(!ev.shiftKey);
		}
		if (mod || ev.altKey) return;
		if (key === "f") this.fit();
		if (!this.edit) return;
		if (ev.key === "Escape" || ev.key === "Delete" || ev.key === "Backspace") {
			ev.preventDefault();
			if (ev.key === "Escape") this.escape();
			else this.removeSelected();
			return;
		}
		const t = TOOLS.find((x) => x[3].toLowerCase() === key);
		if (t) this.setTool(t[0]);
	}

	private bindEvents(): void {
		const { owner } = this.c;
		const observer = new ResizeObserver(() => { if (!this.fitted) this.fit(); });
		observer.observe(this.stage);
		owner.register(() => observer.disconnect());
		owner.registerDomEvent(this.stage, "wheel", (ev: WheelEvent) => this.zoom(ev), { passive: false });
		owner.registerDomEvent(this.stage, "pointerdown", (ev: PointerEvent) => this.onPointerDown(ev));
		owner.registerDomEvent(this.stage, "pointermove", (ev: PointerEvent) => this.onPointerMove(ev));
		owner.registerDomEvent(this.stage, "pointerup", () => this.endDrag());
		owner.registerDomEvent(this.stage, "pointercancel", () => this.endDrag());
		owner.registerDomEvent(this.stage, "contextmenu", (ev: MouseEvent) => { if (this.edit) ev.preventDefault(); });
		owner.registerDomEvent(this.stage, "dblclick", (ev: MouseEvent) => this.onDoubleClick(ev));
		owner.registerDomEvent(this.stage, "keydown", (ev: KeyboardEvent) => this.onKey(ev));
	}

	// ---------- toolbar and layers ----------

	private pickColor(hex: string): void {
		this.aci = hex ? (ACI_BY_HEX.get(hex) ?? D.nearestAci(hex)) : undefined;
		const i = this.sel;
		const aci = this.aci;
		if (i !== undefined) this.change((x) => D.setColor(x, i, aci));
	}

	private pickLayer(layer: string): void {
		this.layer = layer;
		const i = this.sel;
		if (i !== undefined && this.d.ents[i].layer !== layer) this.change((x) => D.setLayer(x, i, layer));
	}

	private buildToolbar(bar: HTMLElement): void {
		this.saveButton = button(bar, "save", "Save (Ctrl/Cmd+S)", () => this.saves?.save(), { text: "Save", cta: true });
		this.saveButton.disabled = true;
		const history = group(bar);
		button(history, "undo-2", "Undo (Ctrl/Cmd+Z)", () => this.step(true));
		button(history, "redo-2", "Redo (Ctrl/Cmd+Shift+Z)", () => this.step(false));
		const tools = group(bar);
		for (const [t, icon, label, key] of TOOLS) {
			const b = button(tools, icon, `${label} (${key})`, () => { this.setTool(t); this.stage.focus(); }, { toggle: true });
			b.disabled = t !== "select" && this.d.entitiesEnd < 0;
			this.toolButtons.set(t, b);
		}
		const style = group(bar);
		colorButton(this.c.owner, style, { icon: "palette", label: "Color", initial: "#808080", pick: (hex) => this.pickColor(hex), rows: () => SWATCH_ROWS, none: "ByLayer" });
		const select = style.createEl("select", { cls: "dropdown unbox-cad-layer-select", attr: { "aria-label": "Layer" } });
		for (const l of this.d.layers.keys()) select.createEl("option", { value: l, text: this.name(l) });
		select.value = this.layer;
		select.addEventListener("change", () => this.pickLayer(select.value));
		this.layerSelect = select;
		const remove = group(bar);
		this.deleteButton = button(remove, "trash-2", "Delete selected (Delete)", () => this.removeSelected(), { warning: true });
		this.deleteButton.disabled = true;
		dockStatus(this.c, bar);
		this.setTool("select");
	}

	private buildLayers(box: HTMLElement): void {
		box.createEl("summary", { text: `Layers (${this.d.layers.size})` });
		for (const l of this.d.layers.values()) {
			const row = box.createEl("label", { cls: "unbox-cad-layer" });
			const check = row.createEl("input", { type: "checkbox" });
			check.checked = l.on;
			check.disabled = !l.on;
			const swatch = l.color === 7 ? "var(--text-normal)" : D.aciHex(l.color);
			row.createSpan({ cls: "unbox-cad-dot" }).setCssProps({ "--unbox-swatch": l.rgb ?? swatch });
			row.createSpan({ text: l.on ? this.name(l.name) : `${this.name(l.name)} (off in the file)` });
			check.addEventListener("change", () => {
				if (check.checked) this.hidden.delete(l.name);
				else this.hidden.add(l.name);
				this.draw();
			});
		}
	}
}
