import { type App, type Plugin, PluginSettingTab, type SettingDefinition, type SettingDefinitionItem, setIcon } from "obsidian";
import { allExtensions } from "./formats.ts";
import { MARK_ICON } from "./mark.ts";
import { ISSUES, REPO } from "./render.ts";
import { DEFAULTS, PALETTES, type Settings, applyPalette, settings } from "./prefs.ts";

export interface SettingsHost extends Plugin {
	saveSettings(): Promise<void>;
	settingsChanged(viewersChanged: boolean): void;
	themeChanged(): void;
}

const link = (name: string, desc: string, url: string): SettingDefinition => ({ name, desc, action: () => window.open(url) });

const VIEWER_KEYS = new Set<string>(["openPdf", "openAudio"]);
/** Settings read only when something is saved: nothing to redraw. */
const QUIET_KEYS = new Set<string>(["autosave"]);

export class UnboxSettingTab extends PluginSettingTab {
	constructor(app: App, private host: SettingsHost) { super(app, host); }

	getControlValue(key: string): unknown {
		return settings[key as keyof Settings];
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		Object.assign(settings, { [key]: value });
		await this.host.saveSettings();
		if (key === "editorTheme") this.host.themeChanged();
		else if (!QUIET_KEYS.has(key)) this.host.settingsChanged(VIEWER_KEYS.has(key));
		if (key === "palette") this.update();
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		const toggle = (key: keyof Settings, name: string, desc: string): SettingDefinition => ({ name, desc, control: { type: "toggle", key, defaultValue: DEFAULTS[key] as boolean } });
		return [
			{
				name: "unbox",
				searchable: false,
				render: (setting) => {
					setting.settingEl.addClass("unbox-brand");
					// render runs again on every refresh with the same settingEl: add the mark once
					if (!setting.settingEl.querySelector(".unbox-brand-mark")) {
						const mark = setting.settingEl.createDiv({ cls: "unbox-brand-mark" });
						setIcon(mark, MARK_ICON);
						setting.settingEl.prepend(mark);
					}
					setting.nameEl.setText("unbox");
					setting.descEl.setText(`Version ${this.host.manifest.version}. Preview ${allExtensions().length} file types, and edit text, PDF, spreadsheets, Word documents and images.`);
				},
			},
			{
				type: "group",
				heading: "Editing",
				items: [
					{
						name: "Open files in",
						desc: "The mode a file starts in when you open it. The Preview and Edit switch above each file still changes it.",
						control: { type: "dropdown", key: "defaultMode", defaultValue: DEFAULTS.defaultMode, options: { edit: "Edit", preview: "Preview" } },
					},
					toggle("autosave", "Autosave", "Save changes on their own a moment after you stop typing, and when you close the file. Off: save with Cmd/Ctrl+S, the Save file command or the Save button."),
					toggle("editInEmbeds", "Edit in embeds", "Show the Preview and Edit switch on files embedded in a note with ![[file]], and edit them there."),
					{
						name: "Editor theme",
						desc: "Light or dark for the editors, the Word editor included. Follow Obsidian uses Obsidian's own mode.",
						control: { type: "dropdown", key: "editorTheme", defaultValue: DEFAULTS.editorTheme, options: { auto: "Follow Obsidian", light: "Light", dark: "Dark" } },
					},
				],
			},
			{
				type: "group",
				heading: "Text",
				items: [
					toggle("lineNumbers", "Line numbers", "Number every line of text, code and settings files, and show the line count."),
					toggle("rainbowIndent", "Rainbow indent", "Color each indent level, so nesting is easy to follow."),
					toggle("rainbowBrackets", "Rainbow brackets", "Color matching brackets by how deep they are."),
					toggle("syntaxColors", "Syntax colors", "Color keywords, strings and comments."),
					toggle("wrap", "Wrap long lines", "Wrap lines that are wider than the view instead of scrolling sideways."),
				],
			},
			{
				type: "group",
				heading: "Colors",
				items: [
					{
						name: "Palette",
						desc: "Pastel palettes from Color Hunt, used for indents, brackets, syntax and the format tags.",
						control: { type: "dropdown", key: "palette", defaultValue: DEFAULTS.palette, options: Object.fromEntries(PALETTES.map((p) => [p.name, p.name])) },
					},
					{
						name: "Colors in this palette",
						searchable: false,
						render: (setting) => {
							const current = PALETTES.find((p) => p.name === settings.palette) ?? PALETTES[0];
							const swatches = setting.controlEl.createDiv({ cls: "unbox-swatches" });
							current.colors.forEach((c, i) => swatches.createSpan({ cls: `unbox-swatch bs-c-${i}`, attr: { title: c } }));
							applyPalette(swatches);
							setting.descEl.appendText("From ");
							current.sources.forEach((code, i) => {
								if (i) setting.descEl.appendText(", ");
								setting.descEl.createEl("a", { text: `#${code.slice(0, 6)}…`, href: `https://colorhunt.co/palette/${code}` });
							});
						},
					},
				],
			},
			{
				type: "group",
				heading: "Viewers",
				items: [
					toggle("openPdf", "Open PDF files here", "Use the unbox PDF editor (add, move, rotate and delete pages, add text) instead of Obsidian's PDF viewer."),
					toggle("openAudio", "Open audio files here", "Use the waveform player for MP3, WAV, FLAC, OGG and M4A too, not only for the formats Obsidian can't play."),
				],
			},
			{
				type: "group",
				heading: "Support",
				items: [
					link("GitHub", "Source code, releases and what's planned next.", REPO),
					link("Sponsor", "Help keep unbox going through GitHub Sponsors.", "https://github.com/sponsors/th3r-dev"),
					link("Report a bug", "Something wrong or missing? Open an issue on GitHub.", ISSUES),
				],
			},
		];
	}
}
