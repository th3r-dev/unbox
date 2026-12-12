import { type App, Component, FileView, Notice, Plugin, TFile, type WorkspaceLeaf, addIcon, normalizePath } from "obsidian";
import { MARK_ICON, MARK_SVG } from "./mark.ts";
import { allExtensions } from "./formats.ts";
import { Preview } from "./render.ts";
import { DEFAULTS, type Settings, settings } from "./prefs.ts";
import { UnboxSettingTab } from "./settings.ts";

const VIEW = "unbox";
const EDITABLE_IMAGES = new Set(["png", "jpg", "jpeg", "webp"]);
const NATIVE_AUDIO = ["mp3", "wav", "flac", "ogg", "m4a", "opus"];

interface EmbedContext { containerEl: HTMLElement }
interface Registry {
	isExtensionRegistered(ext: string): boolean;
	getTypeByExtension?(ext: string): string | undefined;
	registerExtensions(exts: string[], create: unknown): void;
	unregisterExtensions(exts: string[]): void;
}
type Internal = App & { viewRegistry: Registry; embedRegistry: Registry };

class PreviewView extends FileView {
	private preview?: Preview;

	getViewType(): string { return VIEW; }
	getDisplayText(): string { return this.file?.name ?? "Preview"; }
	getIcon(): string { return MARK_ICON; }

	async onLoadFile(file: TFile): Promise<void> {
		this.preview = this.addChild(new Preview(this.app, file, this.contentEl, false));
		await Promise.resolve();
	}

	async onUnloadFile(): Promise<void> {
		if (this.preview) this.removeChild(this.preview);
		this.preview = undefined;
		this.contentEl.empty();
		await Promise.resolve();
	}

	redraw(): void { void this.preview?.draw(); }
}

class PreviewEmbed extends Component {
	private preview?: Component;
	constructor(private app: App, private ctx: EmbedContext, private file: TFile) { super(); }

	loadFile(): void {
		if (this.preview) this.removeChild(this.preview);
		this.preview = this.addChild(new Preview(this.app, this.file, this.ctx.containerEl, true));
	}
}

export default class Unbox extends Plugin {
	private taken = new Map<string, string>();

	async onload(): Promise<void> {
		Object.assign(settings, DEFAULTS, (await this.loadData()) as Partial<Settings> | null);
		addIcon(MARK_ICON, MARK_SVG);
		const app = this.app as Internal;
		const exts = allExtensions().filter((e) => !app.viewRegistry.isExtensionRegistered(e));
		this.registerView(VIEW, (leaf: WorkspaceLeaf) => new PreviewView(leaf));
		const registered = exts.filter((ext) => {
			try { this.registerExtensions([ext], VIEW); return true; } catch { return false; }
		});
		const embeds = registered.filter((e) => !app.embedRegistry.isExtensionRegistered(e));
		app.embedRegistry.registerExtensions(embeds, (ctx: EmbedContext, file: TFile) => new PreviewEmbed(this.app, ctx, file));
		this.register(() => app.embedRegistry.unregisterExtensions(embeds));
		this.applyTakeOver();
		this.register(() => this.giveBack([...this.taken.keys()]));

		this.addSettingTab(new UnboxSettingTab(this.app, this));
		this.addCommand({
			id: "edit-image",
			name: "Edit image",
			checkCallback: (checking) => {
				const file = this.app.workspace.getActiveFile();
				if (!file || !EDITABLE_IMAGES.has(file.extension.toLowerCase())) return false;
				if (!checking) void this.editImage(file);
				return true;
			},
		});
		this.addCommand({ id: "new-pdf", name: "Create a new PDF", callback: () => void this.create("Untitled.pdf", import("./pdfops.ts").then((m) => m.blankPdf())) });
		this.addCommand({ id: "new-spreadsheet", name: "Create a new spreadsheet", callback: () => void this.create("Untitled.xlsx", import("./book.ts").then((m) => m.writeBook([{ name: "Sheet1", data: [["", ""], ["", ""]] }], "xlsx"))) });
		this.registerEvent(this.app.workspace.on("file-menu", (menu, file) => {
			if (!(file instanceof TFile) || !EDITABLE_IMAGES.has(file.extension.toLowerCase())) return;
			menu.addItem((i) => i.setTitle("Edit image").setIcon("crop").onClick(() => void this.editImage(file)));
		}));
	}

	async saveSettings(): Promise<void> {
		await this.saveData(settings);
	}

	settingsChanged(viewersChanged: boolean): void {
		if (viewersChanged) this.applyTakeOver();
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW)) (leaf.view as PreviewView).redraw();
	}

	private applyTakeOver(): void {
		const want = new Set([...(settings.openPdf ? ["pdf"] : []), ...(settings.openAudio ? NATIVE_AUDIO : [])]);
		this.giveBack([...this.taken.keys()].filter((e) => !want.has(e)));
		const reg = (this.app as Internal).viewRegistry;
		for (const ext of want) {
			if (this.taken.has(ext)) continue;
			const before = reg.getTypeByExtension?.(ext);
			if (!before || before === VIEW) continue;
			reg.unregisterExtensions([ext]);
			reg.registerExtensions([ext], VIEW);
			this.taken.set(ext, before);
		}
	}

	private giveBack(exts: string[]): void {
		const reg = (this.app as Internal).viewRegistry;
		for (const ext of exts) {
			const before = this.taken.get(ext);
			if (!before) continue;
			reg.unregisterExtensions([ext]);
			reg.registerExtensions([ext], before);
			this.taken.delete(ext);
		}
	}

	private async editImage(file: TFile): Promise<void> {
		const { ImageEditModal } = await import("./image.ts");
		new ImageEditModal(this.app, file).open();
	}

	private async create(name: string, bytes: Promise<Uint8Array>): Promise<void> {
		const folder = this.app.fileManager.getNewFileParent(this.app.workspace.getActiveFile()?.path ?? "");
		const dir = folder.path === "/" ? "" : `${folder.path}/`;
		const [base, ext] = [name.slice(0, name.lastIndexOf(".")), name.slice(name.lastIndexOf("."))];
		let path = normalizePath(`${dir}${name}`);
		for (let n = 2; this.app.vault.getAbstractFileByPath(path); n++) path = normalizePath(`${dir}${base} ${n}${ext}`);
		const data = await bytes;
		const file = await this.app.vault.createBinary(path, data.slice().buffer);
		await this.app.workspace.getLeaf(true).openFile(file);
		new Notice(`Created ${file.path}`);
	}
}
