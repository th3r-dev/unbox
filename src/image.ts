import Uppy from "@uppy/core";
import ImageEditor from "@uppy/image-editor";
import "@uppy/image-editor/css/style.css";
import { type App, Modal, Notice, type TFile, normalizePath } from "obsidian";
import { button } from "./ctx.ts";
import { applyPalette } from "./prefs.ts";

const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };

export function copyName(file: TFile, taken: (path: string) => boolean): string {
	const dir = file.parent && file.parent.path !== "/" ? `${file.parent.path}/` : "";
	for (let n = 1; ; n++) {
		const path = normalizePath(`${dir}${file.basename} edited${n > 1 ? ` ${n}` : ""}.${file.extension}`);
		if (!taken(path)) return path;
	}
}

export class ImageEditModal extends Modal {
	private uppy?: Uppy;

	constructor(app: App, private file: TFile) { super(app); }

	async onOpen(): Promise<void> {
		this.modalEl.addClass("bucket-sort-image-modal");
		applyPalette(this.modalEl);
		this.setTitle(`Edit ${this.file.name}`);
		const type = MIME[this.file.extension.toLowerCase()] ?? "image/png";
		const bytes = await this.app.vault.readBinary(this.file);
		const stage = this.contentEl.createDiv({ cls: "bucket-sort-image-stage" });
		const uppy = new Uppy({ autoProceed: false });
		this.uppy = uppy;
		uppy.use(ImageEditor, { target: stage, quality: 0.92 });
		const id = uppy.addFile({ name: this.file.name, type, data: new Blob([bytes], { type }) });
		const editor = uppy.getPlugin("ImageEditor");
		const file = uppy.getFile(id);
		if (!editor || !file) { new Notice("The image editor could not start."); this.close(); return; }
		editor.selectFile(file);

		const actions = this.contentEl.createDiv({ cls: "modal-button-container" });
		const buttons: HTMLButtonElement[] = [];
		const finish = (asCopy: boolean) => {
			buttons.forEach((b) => { b.disabled = true; });
			uppy.once("file-editor:complete", (edited) => {
				void (async () => {
					const data = await (edited.data as Blob).arrayBuffer();
					if (asCopy) {
						const path = copyName(this.file, (p) => Boolean(this.app.vault.getAbstractFileByPath(p)));
						await this.app.vault.createBinary(path, data);
						new Notice(`Saved a copy: ${path}`);
					} else {
						await this.app.vault.modifyBinary(this.file, data);
						new Notice(`Saved ${this.file.name}`);
					}
					this.close();
				})();
			});
			editor.save();
		};
		buttons.push(
			button(actions, "x", "Close without saving", () => this.close(), { text: "Cancel" }),
			button(actions, "copy-plus", `Save as a new file next to ${this.file.name}`, () => finish(true), { text: "Save as copy" }),
			button(actions, "save", `Save over ${this.file.name}`, () => finish(false), { text: "Save", cta: true }),
		);
	}

	onClose(): void {
		this.uppy?.destroy();
		this.contentEl.empty();
	}
}
