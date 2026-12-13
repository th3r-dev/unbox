import { type App, type Component, type TFile, setIcon } from "obsidian";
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

export function dockStatus(c: Ctx, bar: HTMLElement): void {
	c.status("idle");
	const save = bar.querySelector(":scope > .mod-cta");
	if (save) {
		save.after(c.statusEl);
		spacer(bar);
	} else {
		spacer(bar);
		bar.appendChild(c.statusEl);
	}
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
