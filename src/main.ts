import { type App, Component, FileView, Plugin, type TFile, type WorkspaceLeaf } from "obsidian";
import { allExtensions } from "./formats.ts";
import { Preview } from "./render.ts";

const VIEW = "bucket-sort";

interface EmbedContext { containerEl: HTMLElement }
interface Registry {
	isExtensionRegistered(ext: string): boolean;
	registerExtensions(exts: string[], create: unknown): void;
	unregisterExtensions(exts: string[]): void;
}
type Internal = App & { viewRegistry: Registry; embedRegistry: Registry };

class PreviewView extends FileView {
	private preview?: Component;

	getViewType(): string { return VIEW; }
	getDisplayText(): string { return this.file?.name ?? "Preview"; }
	getIcon(): string { return "package-open"; }

	async onLoadFile(file: TFile): Promise<void> {
		this.preview = this.addChild(new Preview(this.app, file, this.contentEl, false));
		await Promise.resolve();
	}

	async onUnloadFile(): Promise<void> {
		if (this.preview) this.removeChild(this.preview);
		this.contentEl.empty();
		await Promise.resolve();
	}
}

class PreviewEmbed extends Component {
	private preview?: Component;
	constructor(private app: App, private ctx: EmbedContext, private file: TFile) { super(); }

	loadFile(): void {
		if (this.preview) this.removeChild(this.preview);
		this.preview = this.addChild(new Preview(this.app, this.file, this.ctx.containerEl, true));
	}
}

export default class BucketSort extends Plugin {
	private exts: string[] = [];

	onload(): void {
		const app = this.app as Internal;
		this.exts = allExtensions().filter((e) => !app.viewRegistry.isExtensionRegistered(e));
		this.registerView(VIEW, (leaf: WorkspaceLeaf) => new PreviewView(leaf));
		for (const ext of this.exts) {
			try { this.registerExtensions([ext], VIEW); } catch { this.exts = this.exts.filter((e) => e !== ext); }
		}
		const embeds = this.exts.filter((e) => !app.embedRegistry.isExtensionRegistered(e));
		app.embedRegistry.registerExtensions(embeds, (ctx: EmbedContext, file: TFile) => new PreviewEmbed(this.app, ctx, file));
		this.register(() => app.embedRegistry.unregisterExtensions(embeds));
	}
}
