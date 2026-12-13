import { type App, Modal, Notice, Setting } from "obsidian";
import { type Ctx, button, colorButton, dockStatus, group, toolbar, track } from "./ctx.ts";
import * as D from "./dxf.ts";

type Tool = "select" | "line" | "rect" | "circle" | "text";
type Pt = [number, number];

const SAVE_DELAY = 600;
const HISTORY = 50;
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
		const submit = () => { this.close(); if (text.trim()) this.done(text); };
		new Setting(this.contentEl).setName("Text").addText((t) => {
			t.setValue(text).onChange((v) => { text = v; });
			t.inputEl.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } });
			window.setTimeout(() => t.inputEl.select(), 0);
		});
		new Setting(this.contentEl).addButton((b) => b.setButtonText("Done").setCta().onClick(submit));
	}
}

/** A DXF drawing: pan and zoom, layers to show or hide, and in Edit mode drawing tools that save into the file. */
export function showCad(c: Ctx): void {
	let d = D.parseDxf(D.bytesToRaw(c.bytes));
	const edit = c.edit;
	const uid = `unbox-cad-${Math.random().toString(36).slice(2, 8)}`;
	const name = (raw: string) => D.displayText(d, raw);
	let undo: string[][] = [];
	let redo: string[][] = [];
	let tool: Tool = "select";
	let sel: number | undefined;
	let pts: Pt[] = [];
	let aci: number | undefined;
	let layer = D.headerValue(d, "$CLAYER") ?? "0";
	if (!d.layers.has(layer)) layer = d.layers.keys().next().value ?? "0";
	const hidden = new Set<string>();

	const saves = edit ? track(c, async () => D.rawToBytes(D.dxfText(d)), SAVE_DELAY, (clean) => { if (saveButton) saveButton.disabled = clean; }) : undefined;
	const bar = edit ? toolbar(c.body, "Drawing actions") : undefined;
	let saveButton: HTMLButtonElement | undefined;
	let deleteButton: HTMLButtonElement | undefined;
	let layerSelect: HTMLSelectElement | undefined;
	const toolButtons = new Map<Tool, HTMLButtonElement>();

	const stage = c.body.createDiv({
		cls: "unbox-stage unbox-cad-stage",
		attr: { tabindex: "0", role: edit ? "application" : "img", "aria-roledescription": "drawing" },
	});
	const svg = stage.createSvg("svg", { cls: "unbox-cad", attr: { preserveAspectRatio: "xMidYMid meet" } });
	const defs = svg.createSvg("defs");
	const world = svg.createSvg("g", { attr: { transform: "scale(1 -1)" } });
	const shapesG = world.createSvg("g", { cls: "unbox-cad-shapes" });
	// solid fills (hatches, solids) go under the linework so they never hide it
	const fillsG = shapesG.createSvg("g");
	const linesG = shapesG.createSvg("g");
	const overlay = world.createSvg("g", { cls: "unbox-cad-overlay" });
	const info = c.body.createDiv({ cls: "unbox-note unbox-cad-info" });
	// the info line names the drawing for screen readers (an aria-label would also show as a hover tooltip)
	const infoText = info.createSpan({ attr: { "aria-live": "polite", id: `${uid}-info` } });
	stage.setAttribute("aria-labelledby", infoText.id);
	const coords = info.createSpan({ cls: "unbox-cad-coords" });
	const layersBox = c.body.createEl("details", { cls: "unbox-details unbox-cad-layers" });

	// ---------- drawing ----------

	let shown = 0;
	let size = { w: 0, h: 0 };
	const skipped = new Map<string, number>();
	const blockIds = new Map<string, string>();
	const visible = (l: string) => (d.layers.get(l)?.on ?? true) && !hidden.has(l);

	// Shapes inside a block are drawn by <use>, whose copies don't match this view's CSS: they carry
	// their look as attributes, and color 7 becomes the INSERT's color (theirs is set by CSS).
	let dark = activeDocument.body.hasClass("theme-dark");
	const ink = (color: D.Color, inBlock: boolean) => {
		if (color === "block" || (color === "fg" && inBlock)) return "currentColor";
		return color === "fg" ? color : D.legible(color, dark);
	};

	const drawShape = (parent: SVGElement, s: D.Shape, color: D.Color, inBlock = false): SVGElement | undefined => {
		let el: SVGElement;
		const c = ink(color, inBlock);
		if (s.kind === "path") {
			el = parent.createSvg("path", { attr: { d: s.d, "stroke-width": s.point ? 3 : 1, "vector-effect": "non-scaling-stroke", "stroke-linecap": "round", "stroke-linejoin": "round", fill: "none" } });
			if (s.fill === "pattern") el.setAttribute("fill-opacity", "0.18");
			if (c === "fg") el.addClass("is-fg", ...(s.fill ? ["is-filled"] : []));
			else {
				el.setAttribute("stroke", c);
				if (s.fill) el.setAttribute("fill", c);
			}
		} else if (s.kind === "text") {
			const lines = s.text.split("\n");
			const lead = (s.h * 5) / 3;
			const block = (lines.length - 1) * lead;
			const first = { top: s.h, middle: s.h / 2 - block / 2, bottom: -block - 0.2 * s.h, baseline: 0 }[s.base];
			el = parent.createSvg("text", { attr: { transform: `translate(${s.x} ${s.y}) scale(1 -1) rotate(${-s.rot})`, "font-size": s.h, "text-anchor": s.anchor } });
			lines.forEach((text, k) => { el.createSvg("tspan", { attr: { x: 0, y: first + k * lead } }).textContent = text; });
			if (c === "fg") el.addClass("is-fg");
			else el.setAttribute("fill", c);
		} else {
			const id = blockIds.get(s.name);
			if (!id) return undefined;
			el = parent.createSvg("use", { attr: { href: `#${id}`, transform: `translate(${s.x} ${s.y}) rotate(${s.rot}) scale(${s.sx} ${s.sy})` } });
			if (color === "fg") el.addClass("is-fg-color");
			else if (color !== "block") el.setAttribute("color", D.legible(color, dark));
		}
		if (s.mirror) el.setAttribute("transform", `scale(-1 1) ${el.getAttribute("transform") ?? ""}`);
		return el;
	};

	const want = (block: string) => {
		const b = d.blocks.get(block);
		if (!b || blockIds.has(block)) return;
		blockIds.set(block, `${uid}-${blockIds.size}`);
		for (const e of b.ents) for (const s of D.shapesOf(d, e) ?? []) if (s.kind === "block") want(s.name);
	};

	const draw = () => {
		defs.empty();
		fillsG.empty();
		linesG.empty();
		overlay.empty();
		blockIds.clear();
		skipped.clear();
		shown = 0;
		const model = d.ents.map((e, i) => ({ e, i, s: D.inModel(e) ? D.shapesOf(d, e) : [] }));
		for (const { s } of model) for (const x of s ?? []) if (x.kind === "block") want(x.name);
		for (const [blockName, id] of blockIds) {
			const b = d.blocks.get(blockName);
			if (!b) continue;
			const g = defs.createSvg("g", { attr: { id, transform: `translate(${-b.base[0]} ${-b.base[1]})` } });
			for (const e of b.ents) {
				if (!visible(e.layer) && e.layer !== "0") continue;
				const color = D.colorOf(d, e, e.layer, true);
				for (const s of D.shapesOf(d, e) ?? []) drawShape(g, s, color, true);
			}
		}
		for (const { e, i, s } of model) {
			if (!s) { skipped.set(e.type, (skipped.get(e.type) ?? 0) + 1); continue; }
			if (!s.length || !visible(e.layer)) continue;
			const color = D.colorOf(d, e, e.layer, false);
			const layerG = s.every((x) => x.kind === "path" && x.fill) ? fillsG : linesG;
			const target = s.length > 1 ? layerG.createSvg("g") : layerG;
			const first = s.map((x) => drawShape(target, x, color))[0];
			const el = s.length > 1 ? target : first;
			if (el) { el.dataset.i = String(i); shown++; }
		}
		if (sel !== undefined) shapesG.querySelector(`[data-i="${sel}"]`)?.addClass("is-selected");
		describe();
	};

	// ---------- view: pan, zoom, fit ----------

	let vb = { x: 0, y: 0, w: 1, h: 1 };
	let fitted = false;
	const setViewBox = () => svg.setAttribute("viewBox", `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
	const fit = () => {
		const b = shapesG.getBBox();
		if (!stage.clientWidth || (!b.width && !b.height)) return;
		size = { w: b.width, h: b.height };
		const pad = Math.max(b.width, b.height) * 0.05 || 1;
		vb = { x: b.x - pad, y: -(b.y + b.height) - pad, w: b.width + 2 * pad, h: b.height + 2 * pad };
		setViewBox();
		fitted = true;
		describe();
	};
	const toRoot = (ev: { clientX: number; clientY: number }) => {
		const m = svg.getScreenCTM();
		return m ? new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m.inverse()) : new DOMPoint();
	};
	/** The point under the pointer, rounded to what one screen pixel covers at this zoom (so 1400, not 1400.00005). */
	const toWorld = (ev: { clientX: number; clientY: number }): Pt => {
		const p = toRoot(ev);
		const px = vb.w / (stage.clientWidth || 1);
		const step = 10 ** Math.floor(Math.log10(px || 1));
		const round = (v: number) => Math.round(v / step) * step;
		return [round(p.x), round(-p.y)];
	};
	const observer = new ResizeObserver(() => { if (!fitted) fit(); });
	observer.observe(stage);
	c.owner.register(() => observer.disconnect());

	c.owner.registerDomEvent(stage, "wheel", (ev: WheelEvent) => {
		ev.preventDefault();
		const p = toRoot(ev);
		const k = Math.exp(ev.deltaY * (ev.ctrlKey ? 0.01 : 0.0015));
		vb = { x: p.x - (p.x - vb.x) * k, y: p.y - (p.y - vb.y) * k, w: vb.w * k, h: vb.h * k };
		setViewBox();
	}, { passive: false });

	// ---------- edits ----------

	const change = (fn: (x: D.Dxf) => D.Dxf) => {
		let next: D.Dxf;
		try { next = fn(d); } catch (e) { new Notice(`Could not change the drawing: ${e instanceof Error ? e.message : String(e)}`); return; }
		undo.push(d.lines);
		// ponytail: each step keeps a copy of the line list; a huge drawing keeps fewer steps
		if (undo.length > (d.lines.length > 500_000 ? 5 : HISTORY)) undo.shift();
		redo = [];
		d = next;
		saves?.changed();
		draw();
	};
	const step = (from: string[][], to: string[][]) => {
		const lines = from.pop();
		if (!lines) return;
		to.push(d.lines);
		d = D.withLines(d, lines);
		select(undefined);
		saves?.changed();
		draw();
	};
	const select = (i: number | undefined) => {
		sel = i;
		shapesG.querySelector(".is-selected")?.removeClass("is-selected");
		if (i !== undefined) shapesG.querySelector(`[data-i="${i}"]`)?.addClass("is-selected");
		if (deleteButton) deleteButton.disabled = i === undefined;
		if (i !== undefined && layerSelect && d.layers.has(d.ents[i].layer)) layerSelect.value = d.ents[i].layer;
		describe();
	};
	const removeSelected = () => {
		if (sel === undefined) return;
		const i = sel;
		select(undefined);
		change((x) => D.removeEnt(x, i));
	};
	const textHeight = () => {
		const hs = d.ents.filter((e) => e.type === "TEXT" || e.type === "MTEXT").map((e) => D.num(e, 40)).filter((h) => h > 0).sort((a, b) => a - b);
		return hs.length ? hs[Math.floor(hs.length / 2)] : vb.h / 30;
	};
	const add = (n: D.NewEnt) => change((x) => D.addEnt(x, n, layer, aci));
	const ortho = (from: Pt, to: Pt, on: boolean): Pt => {
		if (!on) return to;
		return Math.abs(to[0] - from[0]) > Math.abs(to[1] - from[1]) ? [to[0], from[1]] : [from[0], to[1]];
	};

	const setTool = (t: Tool) => {
		tool = t;
		pts = [];
		overlay.empty();
		if (t !== "select") select(undefined);
		for (const [k, b] of toolButtons) b.setAttribute("aria-pressed", String(k === t));
		stage.toggleClass("is-drawing", t !== "select");
		describe();
	};

	const describe = () => {
		if (edit) {
			const [, , , , first, then] = TOOLS.find((t) => t[0] === tool) ?? TOOLS[0];
			const e = sel === undefined ? undefined : d.ents[sel];
			infoText.setText(e ? `${e.type} on layer ${name(e.layer)}.${D.movable(e) ? " Drag to move." : ""} Delete removes it.` : pts.length && then ? then : first);
			return;
		}
		const parts = [`${shown.toLocaleString()} shapes`];
		if (size.w || size.h) parts.push(`${+size.w.toPrecision(4)} × ${+size.h.toPrecision(4)}${UNITS[Number(D.headerValue(d, "$INSUNITS"))] ?? ""}`);
		if (skipped.size) parts.push(`not drawn: ${[...skipped].map(([t, n]) => `${n} ${t}`).join(", ")}`);
		parts.push("drag to pan, scroll to zoom, double-click to fit");
		infoText.setText(parts.join(" · "));
	};

	// ---------- pointer and keys ----------

	const hit = (ev: MouseEvent): number | undefined => {
		for (const [dx, dy] of HIT_OFFSETS) {
			for (const el of stage.doc.elementsFromPoint(ev.clientX + dx, ev.clientY + dy)) {
				if (!shapesG.contains(el)) continue;
				const i = el.closest<SVGElement>("[data-i]")?.dataset.i;
				if (i !== undefined) return Number(i);
			}
		}
		return undefined;
	};

	type Drag = { kind: "pan"; x: number; y: number; vb: typeof vb } | { kind: "move"; i: number; from: Pt; el: SVGElement; base: string; by: Pt };
	let drag: Drag | undefined;

	const click = (p: Pt) => {
		if (tool === "text") {
			new TextPrompt(c.app, "Add text", "", (text) => add({ type: "text", at: p, h: textHeight(), text })).open();
			return;
		}
		if (!pts.length) { pts = [p]; describe(); return; }
		const a = pts[0];
		if (tool === "line") { add({ type: "line", a, b: p }); pts = [p]; }
		else if (tool === "rect") { add({ type: "rect", a, b: p }); pts = []; }
		else if (tool === "circle") { add({ type: "circle", c: a, r: Math.hypot(p[0] - a[0], p[1] - a[1]) }); pts = []; }
		describe();
	};

	const preview = (p: Pt) => {
		overlay.empty();
		if (!pts.length) return;
		const a = pts[0];
		const dPath = tool === "line" ? `M${a[0]} ${a[1]}L${p[0]} ${p[1]}`
			: tool === "rect" ? `M${a[0]} ${a[1]}H${p[0]}V${p[1]}H${a[0]}Z`
			: D.circlePath(a[0], a[1], Math.hypot(p[0] - a[0], p[1] - a[1]));
		overlay.createSvg("path", { attr: { d: dPath } });
	};

	c.owner.registerDomEvent(stage, "pointerdown", (ev: PointerEvent) => {
		stage.focus();
		const pan = () => { drag = { kind: "pan", x: ev.clientX, y: ev.clientY, vb: { ...vb } }; stage.addClass("is-panning"); stage.setPointerCapture(ev.pointerId); };
		if (ev.button === 1 || (ev.button === 0 && !edit)) { ev.preventDefault(); pan(); return; }
		if (!edit) return;
		if (ev.button === 2) { if (pts.length) { pts = []; overlay.empty(); describe(); } return; }
		if (ev.button !== 0) return;
		if (tool !== "select") { const from = pts[0]; click(from ? ortho(from, toWorld(ev), ev.shiftKey && tool === "line") : toWorld(ev)); return; }
		const i = hit(ev);
		select(i);
		if (i === undefined) { pan(); return; }
		const el = shapesG.querySelector<SVGElement>(`[data-i="${i}"]`);
		if (!el || !D.movable(d.ents[i])) return;
		drag = { kind: "move", i, from: toWorld(ev), el, base: el.getAttribute("transform") ?? "", by: [0, 0] };
		stage.setPointerCapture(ev.pointerId);
	});

	c.owner.registerDomEvent(stage, "pointermove", (ev: PointerEvent) => {
		const p = toWorld(ev);
		if (edit) coords.setText(`X ${+p[0].toFixed(2)}  Y ${+p[1].toFixed(2)}`);
		if (drag?.kind === "pan") {
			const m = svg.getScreenCTM();
			if (!m) return;
			vb = { ...drag.vb, x: drag.vb.x - (ev.clientX - drag.x) / m.a, y: drag.vb.y - (ev.clientY - drag.y) / m.d };
			setViewBox();
		} else if (drag?.kind === "move") {
			const to = ortho(drag.from, p, ev.shiftKey);
			drag.by = [to[0] - drag.from[0], to[1] - drag.from[1]];
			drag.el.setAttribute("transform", `translate(${drag.by[0]} ${drag.by[1]}) ${drag.base}`);
		} else if (edit && pts.length) preview(ortho(pts[0], p, ev.shiftKey && tool === "line"));
	});

	const endDrag = () => {
		stage.removeClass("is-panning");
		const done = drag;
		drag = undefined;
		if (done?.kind === "move" && (done.by[0] || done.by[1])) change((x) => D.moveEnt(x, done.i, done.by[0], done.by[1]));
	};
	c.owner.registerDomEvent(stage, "pointerup", endDrag);
	c.owner.registerDomEvent(stage, "pointercancel", endDrag);
	c.owner.registerDomEvent(stage, "contextmenu", (ev: MouseEvent) => { if (edit) ev.preventDefault(); });

	c.owner.registerDomEvent(stage, "dblclick", (ev: MouseEvent) => {
		const i = edit && tool === "select" ? hit(ev) : undefined;
		const e = i === undefined ? undefined : d.ents[i];
		if (i === undefined || !e || !["TEXT", "MTEXT"].includes(e.type)) { if (!edit || tool === "select") fit(); return; }
		const shape = D.shapesOf(d, e)?.[0];
		new TextPrompt(c.app, "Edit text", shape?.kind === "text" ? shape.text : "", (text) => change((x) => D.setText(x, i, text))).open();
	});

	c.owner.registerDomEvent(stage, "keydown", (ev: KeyboardEvent) => {
		const mod = ev.metaKey || ev.ctrlKey;
		if (edit && mod && ev.key.toLowerCase() === "z") { ev.preventDefault(); if (ev.shiftKey) step(redo, undo); else step(undo, redo); return; }
		if (mod || ev.altKey) return;
		if (ev.key.toLowerCase() === "f") { fit(); return; }
		if (!edit) return;
		if (ev.key === "Escape") {
			ev.preventDefault();
			if (pts.length) { pts = []; overlay.empty(); describe(); } else if (tool !== "select") setTool("select"); else select(undefined);
		} else if (ev.key === "Delete" || ev.key === "Backspace") { ev.preventDefault(); removeSelected(); }
		else {
			const t = TOOLS.find((x) => x[3].toLowerCase() === ev.key.toLowerCase());
			if (t) setTool(t[0]);
		}
	});

	// ---------- toolbar and layers ----------

	if (bar) {
		saveButton = button(bar, "save", "Save (Ctrl/Cmd+S)", () => saves?.save(), { text: "Save", cta: true });
		saveButton.disabled = true;
		const history = group(bar);
		button(history, "undo-2", "Undo (Ctrl/Cmd+Z)", () => step(undo, redo));
		button(history, "redo-2", "Redo (Ctrl/Cmd+Shift+Z)", () => step(redo, undo));
		const tools = group(bar);
		for (const [t, icon, label, key] of TOOLS) {
			const b = button(tools, icon, `${label} (${key})`, () => { setTool(t); stage.focus(); }, { toggle: true });
			if (t !== "select" && d.entitiesEnd < 0) b.disabled = true;
			toolButtons.set(t, b);
		}
		const style = group(bar);
		colorButton(c.owner, style, "palette", "Color", "#808080", (hex) => {
			aci = hex ? (ACI_BY_HEX.get(hex) ?? D.nearestAci(hex)) : undefined;
			const i = sel;
			if (i !== undefined) change((x) => D.setColor(x, i, aci));
		}, () => SWATCH_ROWS, "ByLayer");
		layerSelect = style.createEl("select", { cls: "dropdown unbox-cad-layer-select", attr: { "aria-label": "Layer" } });
		for (const l of d.layers.keys()) layerSelect.createEl("option", { value: l, text: name(l) });
		layerSelect.value = layer;
		layerSelect.addEventListener("change", () => {
			layer = layerSelect?.value ?? layer;
			const i = sel;
			if (i !== undefined && d.ents[i].layer !== layer) change((x) => D.setLayer(x, i, layer));
		});
		const remove = group(bar);
		deleteButton = button(remove, "trash-2", "Delete selected (Delete)", removeSelected, { warning: true });
		deleteButton.disabled = true;
		dockStatus(c, bar);
		setTool("select");
	}

	layersBox.createEl("summary", { text: `Layers (${d.layers.size})` });
	for (const l of d.layers.values()) {
		const row = layersBox.createEl("label", { cls: "unbox-cad-layer" });
		const box = row.createEl("input", { type: "checkbox" });
		box.checked = l.on;
		box.disabled = !l.on;
		row.createSpan({ cls: "unbox-cad-dot" }).setCssProps({ "--unbox-swatch": l.rgb ?? (l.color === 7 ? "var(--text-normal)" : D.aciHex(l.color)) });
		row.createSpan({ text: l.on ? name(l.name) : `${name(l.name)} (off in the file)` });
		box.addEventListener("change", () => { if (box.checked) hidden.delete(l.name); else hidden.add(l.name); draw(); });
	}

	c.retheme = () => { dark = activeDocument.body.hasClass("theme-dark"); draw(); };
	info.toggleClass("is-edit", edit);
	draw();
	fit();
}
