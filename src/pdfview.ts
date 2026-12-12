import { type App, FuzzySuggestModal, Modal, Notice, Setting, type TFile, loadPdfJs } from "obsidian";
import { type Ctx, button, stamp, toolbar } from "./ctx.ts";
import { addBlank, addText, duplicatePage, insertPdf, movePage, removePage, rotatePage } from "./pdfops.ts";

interface PdfPage { getViewport(o: { scale: number }): { width: number; height: number }; render(o: object): { promise: Promise<void> } }
interface PdfDoc { numPages: number; getPage(n: number): Promise<PdfPage>; destroy(): Promise<void> }
interface PdfJs { getDocument(o: { data: Uint8Array }): { promise: Promise<PdfDoc> } }

async function openPdf(bytes: Uint8Array): Promise<PdfDoc> {
	const pdfjs = (await loadPdfJs()) as PdfJs;
	return pdfjs.getDocument({ data: bytes.slice() }).promise;
}

export async function renderPage(doc: PdfDoc, n: number, canvas: HTMLCanvasElement, width: number): Promise<void> {
	const page = await doc.getPage(n);
	const base = page.getViewport({ scale: 1 });
	const scale = (width / base.width) * window.devicePixelRatio;
	const viewport = page.getViewport({ scale });
	canvas.width = viewport.width;
	canvas.height = viewport.height;
	await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
}

export async function showFirstPage(c: Ctx): Promise<void> {
	const doc = await openPdf(c.bytes);
	c.owner.register(() => { void doc.destroy(); });
	const canvas = c.body.createEl("canvas", { cls: "bucket-sort-image" });
	await renderPage(doc, 1, canvas, 900);
	c.body.createDiv({ cls: "bucket-sort-note", text: `Page 1 of ${doc.numPages}` });
}

class TextPrompt extends Modal {
	private value = "";
	constructor(app: App, private done: (text: string) => void) { super(app); }
	onOpen(): void {
		this.setTitle("Add text to the page");
		new Setting(this.contentEl).setName("Text").addText((t) => {
			t.onChange((v) => { this.value = v; });
			t.inputEl.addEventListener("keydown", (e) => { if (e.key === "Enter") this.submit(); });
			window.setTimeout(() => t.inputEl.focus(), 0);
		});
		new Setting(this.contentEl).addButton((b) => b.setButtonText("Add").setCta().onClick(() => this.submit()));
	}
	private submit(): void { if (this.value.trim()) this.done(this.value); this.close(); }
}

class PdfPicker extends FuzzySuggestModal<TFile> {
	constructor(app: App, private self: TFile, private done: (f: TFile) => void) { super(app); this.setPlaceholder("Pick a PDF to insert after the selected page"); }
	getItems(): TFile[] { return this.app.vault.getFiles().filter((f) => f.extension.toLowerCase() === "pdf" && f.path !== this.self.path); }
	getItemText(f: TFile): string { return f.path; }
	onChooseItem(f: TFile): void { this.done(f); }
}

export async function showPdfEditor(c: Ctx): Promise<void> {
	let bytes = c.bytes;
	const undo: Uint8Array[] = [];
	let selected = 0;
	let placing = false;
	let doc: PdfDoc | undefined;
	const bar = c.edit ? toolbar(c.body) : undefined;
	const info = c.body.createDiv({ cls: "bucket-sort-note" });
	const grid = c.body.createDiv({ cls: "bucket-sort-pages" });
	let observer: IntersectionObserver | undefined;
	c.owner.register(() => { observer?.disconnect(); void doc?.destroy(); });

	const draw = async () => {
		observer?.disconnect();
		await doc?.destroy();
		doc = await openPdf(bytes);
		const pdf = doc;
		selected = Math.min(selected, pdf.numPages - 1);
		grid.empty();
		info.setText(`${pdf.numPages} ${pdf.numPages === 1 ? "page" : "pages"}${c.edit ? " · select a page, then use the buttons above" : ""}`);
		observer = new IntersectionObserver((entries) => {
			for (const e of entries) {
				if (!e.isIntersecting) continue;
				const canvas = e.target as HTMLCanvasElement;
				observer?.unobserve(canvas);
				void renderPage(pdf, Number(canvas.dataset.page), canvas, canvas.clientWidth || 700);
			}
		}, { rootMargin: "400px" });
		for (let i = 0; i < pdf.numPages; i++) {
			const card = grid.createDiv({ cls: `bucket-sort-page${i === selected && c.edit ? " is-selected" : ""}` });
			const canvas = card.createEl("canvas", { attr: { "data-page": String(i + 1) } });
			card.createDiv({ cls: "bucket-sort-page-label", text: `Page ${i + 1}` });
			if (c.edit) {
				card.addEventListener("click", (ev) => {
					if (placing && i === selected) {
						placing = false;
						grid.removeClass("is-placing");
						const r = canvas.getBoundingClientRect();
						const fx = (ev.clientX - r.left) / r.width;
						const fy = (ev.clientY - r.top) / r.height;
						new TextPrompt(c.app, (text) => void apply((b) => addText(b, i, fx, fy, text))).open();
						return;
					}
					selected = i;
					grid.querySelectorAll(".bucket-sort-page").forEach((el, k) => el.toggleClass("is-selected", k === i));
				});
			}
			observer.observe(canvas);
		}
	};

	const apply = async (op: (b: Uint8Array) => Promise<Uint8Array>, select?: (n: number) => number) => {
		try {
			const next = await op(bytes);
			undo.push(bytes);
			bytes = next;
			if (select) selected = select(selected);
			await c.save(bytes);
			c.status(`Saved ${stamp()}`);
			await draw();
		} catch (e) {
			new Notice(e instanceof Error ? e.message : String(e));
		}
	};

	if (bar) {
		button(bar, "file-plus", "Add a blank page after the selected one", () => apply((b) => addBlank(b, selected + 1), (s) => s + 1), "Add page");
		button(bar, "files", "Insert pages from another PDF after the selected one", () => new PdfPicker(c.app, c.file, (f) => {
			void c.app.vault.readBinary(f).then((other) => apply((b) => insertPdf(b, new Uint8Array(other), selected + 1), (s) => s + 1));
		}).open(), "Insert PDF");
		button(bar, "copy", "Duplicate the selected page", () => apply((b) => duplicatePage(b, selected), (s) => s + 1));
		button(bar, "rotate-ccw", "Turn the selected page left", () => apply((b) => rotatePage(b, selected, -90)));
		button(bar, "rotate-cw", "Turn the selected page right", () => apply((b) => rotatePage(b, selected, 90)));
		button(bar, "arrow-up", "Move the selected page up", () => apply((b) => movePage(b, selected, selected - 1), (s) => Math.max(0, s - 1)));
		button(bar, "arrow-down", "Move the selected page down", () => apply((b) => movePage(b, selected, selected + 1), (s) => s + 1));
		button(bar, "type", "Add text: then click where it goes on the selected page", () => {
			placing = true;
			grid.addClass("is-placing");
			new Notice("Click on the selected page where the text should go.");
		}, "Add text");
		button(bar, "trash-2", "Delete the selected page", () => apply((b) => removePage(b, selected)));
		button(bar, "undo-2", "Undo the last change", async () => {
			const prev = undo.pop();
			if (!prev) { new Notice("Nothing to undo."); return; }
			bytes = prev;
			await c.save(bytes);
			c.status(`Undone, saved ${stamp()}`);
			await draw();
		});
		bar.createSpan({ cls: "bucket-sort-note", text: "Every change saves the file. Rewriting drops digital signatures." });
	}
	await draw();
}
