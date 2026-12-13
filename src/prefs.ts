export interface Palette { name: string; colors: string[]; sources: string[] }

export const PALETTES: Palette[] = [
	{
		name: "Pastel rainbow",
		colors: ["#f5a89a", "#ffeeb3", "#b4d7cd", "#a6c8e2", "#9fa0ff", "#f8bed7"],
		sources: ["ffefd26ab0aff5a89afff2a5", "ffeeb3b4d7cd8ea8c3f47321", "f4baa3f4f0e2a6c8e2619dc6", "9fa0ffd5e8e6fff3e3ff7171", "fbebdaf8bed7c092ad92745b"],
	},
	{
		name: "Sea and sand",
		colors: ["#6ab0af", "#b4d7cd", "#bfe7ea", "#a6c8e2", "#f4baa3", "#ffefd2"],
		sources: ["ffefd26ab0aff5a89afff2a5", "ffeeb3b4d7cd8ea8c3f47321", "ffead3bfe7eae89b5bd46743", "f4baa3f4f0e2a6c8e2619dc6"],
	},
	{
		name: "Berry",
		colors: ["#cb7087", "#edbeca", "#ffd6dc", "#af8eb1", "#b7d0cc", "#f1e3c4"],
		sources: ["cb7087edbecaffd6dcfff1e4", "774d78af8eb1b7d0ccf1e3c4"],
	},
];

export type EditorTheme = "auto" | "light" | "dark";

export interface Settings {
	defaultMode: "edit" | "preview";
	autosave: boolean;
	editInEmbeds: boolean;
	editorTheme: EditorTheme;
	lineNumbers: boolean;
	rainbowIndent: boolean;
	rainbowBrackets: boolean;
	syntaxColors: boolean;
	wrap: boolean;
	palette: string;
	openPdf: boolean;
	openAudio: boolean;
}

export const DEFAULTS: Settings = {
	defaultMode: "edit",
	autosave: true,
	editInEmbeds: false,
	editorTheme: "auto",
	lineNumbers: true,
	rainbowIndent: true,
	rainbowBrackets: true,
	syntaxColors: true,
	wrap: false,
	palette: PALETTES[0].name,
	openPdf: true,
	openAudio: false,
};

export const settings: Settings = { ...DEFAULTS };

export function paletteColors(): string[] {
	return (PALETTES.find((p) => p.name === settings.palette) ?? PALETTES[0]).colors;
}

export function applyPalette(el: HTMLElement): void {
	paletteColors().forEach((c, i) => el.style.setProperty(`--bs-c${i}`, c));
}


/** The light or dark mode editors use: the setting, or Obsidian's own mode on Follow Obsidian. */
export function isDark(): boolean {
	return settings.editorTheme === "auto" ? activeDocument.body.hasClass("theme-dark") : settings.editorTheme === "dark";
}

/** Forced themes set Obsidian's color variables on the element itself (Obsidian sets them on body). */
export function applyTheme(el: HTMLElement): void {
	el.toggleClass("unbox-light", settings.editorTheme === "light");
	el.toggleClass("unbox-dark", settings.editorTheme === "dark");
}
