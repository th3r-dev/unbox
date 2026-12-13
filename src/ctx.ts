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
