import { type App, type Component, Notice, type TFile, setIcon } from "obsidian";
import { settings } from "./prefs.ts";
import { Tracker } from "./save.ts";
import type { Detected } from "./sniff.ts";

export type SaveState = "idle" | "saved" | "dirty" | "busy" | "error";

export interface Ctx {
	app: App;
	file: TFile;
	ext: string;
	bytes: Uint8Array;
	body: HTMLElement;
	owner: Component;
	detected?: Detected;
	embed: boolean;
	edit: boolean;
	statusEl: HTMLElement;
	save(data: string | Uint8Array): Promise<void>;
	status(state: SaveState, text?: string): void;
	/** Set by an editor that has unsaved state: Cmd/Ctrl+S and the Save file command call it. */
	saveNow?: () => Promise<void>;
	/** Cmd/Ctrl + letter shortcuts the editor owns while focus is in it (Obsidian's own hotkeys would take them). */
	keys?: Record<string, () => void>;
	/** Set by an editor that draws its own theme (the Word editor): called when light or dark changes. */
	retheme?: () => void;
}

/**
 * Unsaved-change tracking for an editor: status chip, autosave after `delay` ms when the setting is
 * on, Cmd/Ctrl+S through `c.saveNow`, and a save (or a "dropped" notice) when the editor closes.
 */
export function track(c: Ctx, write: () => Promise<string | Uint8Array>, delay: number, onClean?: (clean: boolean) => void): Tracker {
	const t = new Tracker({
		delay,
		timers: window,
		autosave: () => settings.autosave,
		write: async () => c.save(await write()),
		onState: (state) => { c.status(state); onClean?.(state === "saved"); },
		onError: (e) => new Notice(`Could not save ${c.file.name}: ${e instanceof Error ? e.message : String(e)}`),
	});
	c.saveNow = () => t.save();
	c.owner.register(() => {
		if (t.close() === "dropped") new Notice(`${c.file.name}: unsaved changes were dropped. Turn on Autosave in the unbox settings to keep them.`);
	});
	return t;
}

export interface ButtonOptions { text?: string; cta?: boolean; warning?: boolean; toggle?: boolean }

const STATUS_ICON: Record<SaveState, string> = { idle: "circle", saved: "check", dirty: "circle-dot", busy: "loader", error: "alert-triangle" };
const STATUS_TEXT: Record<SaveState, string> = { idle: "No changes", saved: "Saved", dirty: "Unsaved", busy: "Saving", error: "Not saved" };

export function stamp(): string {
	return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function showStatus(el: HTMLElement, state: SaveState, text?: string): void {
	el.empty();
	el.className = `unbox-status is-${state}`;
	setIcon(el.createSpan({ cls: "unbox-status-icon" }), STATUS_ICON[state]);
	el.createSpan({ text: text ?? (state === "saved" ? `${STATUS_TEXT.saved} ${stamp()}` : STATUS_TEXT[state]) });
}

export function toolbar(el: HTMLElement, label: string): HTMLElement {
	return el.createDiv({ cls: "unbox-toolbar", attr: { role: "toolbar", "aria-label": label } });
}

export function group(bar: HTMLElement): HTMLElement {
	return bar.createDiv({ cls: "unbox-group", attr: { role: "group" } });
}

function spacer(bar: HTMLElement): void {
	bar.lastElementChild?.addClass("is-before-spacer");
	bar.createDiv({ cls: "unbox-spacer" });
}

/** Ends a toolbar the same way in every editor: a spacer, the save status, then the Save button. */
export function dockStatus(c: Ctx, bar: HTMLElement): void {
	c.status("idle");
	const save = bar.querySelector(":scope > .mod-cta");
	spacer(bar);
	bar.appendChild(c.statusEl);
	if (save) bar.appendChild(save);
}

export function button(parent: HTMLElement, icon: string, label: string, onClick: () => unknown, opts: ButtonOptions = {}): HTMLButtonElement {
	const cls = ["unbox-action", opts.text ? "has-text" : "clickable-icon"];
	if (opts.cta) cls.push("mod-cta");
	if (opts.warning) cls.push("mod-warning");
	const b = parent.createEl("button", { cls, attr: { "aria-label": label, type: "button" } });
	if (opts.toggle) b.setAttribute("aria-pressed", "false");
	setIcon(b.createSpan({ cls: "unbox-action-icon" }), icon);
	if (opts.text) b.createSpan({ text: opts.text });
	b.addEventListener("click", () => { if (!b.disabled) void onClick(); });
	return b;
}

/**
 * A toolbar button that opens a small swatch popover: one grid per row of [name, hex], a custom pick
 * and None ("", labelled `none`). The bar under the icon shows the last color.
 */
export interface ColorButtonOptions {
	icon: string;
	label: string;
	initial: string;
	pick: (hex: string) => void;
	rows: () => [string, string][][];
	none?: string;
}

export function colorButton(owner: Component, parent: HTMLElement, o: ColorButtonOptions): HTMLButtonElement {
	const { icon, label, initial, pick, rows, none = "None" } = o;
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
		for (const r of rows()) row(r);
		const foot = pop.createDiv({ cls: "unbox-color-foot" });
		const action = (iconName: string, text: string, run: () => void) => {
			const a = foot.createEl("button", { cls: "unbox-color-action", attr: { type: "button" } });
			setIcon(a.createSpan({ attr: { "aria-hidden": "true" } }), iconName);
			a.createSpan({ text });
			a.addEventListener("click", run);
		};
		action("pipette", "Custom", () => { close(); input.click(); });
		action("ban", none, () => use(""));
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
