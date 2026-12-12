import { type App, type Component, type TFile, setIcon } from "obsidian";
import type { Detected } from "./sniff.ts";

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
	save(data: string | Uint8Array): Promise<void>;
	status(text: string): void;
}

export function toolbar(el: HTMLElement): HTMLElement {
	return el.createDiv({ cls: "bucket-sort-toolbar" });
}

export function button(bar: HTMLElement, icon: string, label: string, onClick: () => unknown, text?: string): HTMLButtonElement {
	const b = bar.createEl("button", { cls: "bucket-sort-button", attr: { "aria-label": label, type: "button" } });
	setIcon(b, icon);
	if (text) b.createSpan({ text });
	b.addEventListener("click", () => { void onClick(); });
	return b;
}

export function stamp(): string {
	return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}
