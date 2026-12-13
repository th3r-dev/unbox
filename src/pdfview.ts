import { type App, FuzzySuggestModal, Modal, Notice, Setting, TFile, loadPdfJs } from "obsidian";
import { type Ctx, button, dockStatus, group, stamp, toolbar } from "./ctx.ts";
import { addBlank, addText, isSigned, duplicatePage, insertPdf, movePage, removePage, rotatePage } from "./pdfops.ts";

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
	const canvas = c.body.createEl("canvas", { cls: "unbox-image" });
	await renderPage(doc, 1, canvas, 900);
	c.body.createDiv({ cls: "unbox-note", text: `Page 1 of ${doc.numPages}` });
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
	constructor(app: App, private readonly self: TFile, private readonly done: (f: TFile) => void) { super(app); this.setPlaceholder("Pick a PDF from this folder to insert after the selected page"); }
	getItems(): TFile[] {
		return (this.self.parent?.children ?? []).filter((f): f is TFile => f instanceof TFile && f.extension.toLowerCase() === "pdf" && f !== this.self);
	}
	getItemText(f: TFile): string { return f.name; }
	onChooseItem(f: TFile): void { this.done(f); }
}


export async function showPdfEditor(c: Ctx): Promise<void> {
	let bytes = c.bytes;
	const undo: Uint8Array[] = [];
	let selected = 0;
	let pages = 0;
	let placing = false;
	let doc: PdfDoc | undefined;
	const bar = c.edit ? toolbar(c.body, "Page actions") : undefined;
	if (c.edit && isSigned(bytes)) c.body.createDiv({ cls: "unbox-note is-warning", text: "Signed PDF: any change removes the signature." });
	const grid = c.body.createDiv({ cls: "unbox-pages" });
	let observer: IntersectionObserver | undefined;
	let refresh = () => {};
	c.owner.register(() => { observer?.disconnect(); void doc?.destroy(); });

	const setPlacing = (on: boolean) => {
		placing = on;
		grid.toggleClass("is-placing", on);
		refresh();
	};

	const select = (i: number) => {
		selected = i;
		grid.querySelectorAll(".unbox-page").forEach((el, k) => {
			el.toggleClass("is-selected", k === i);
			el.setAttribute("aria-pressed", String(k === i));
		});
		refresh();
	};

	const draw = async () => {
		observer?.disconnect();
		await doc?.destroy();
		doc = await openPdf(bytes);
		const pdf = doc;
		pages = pdf.numPages;
		selected = Math.min(selected, pages - 1);
		grid.empty();
		observer = new IntersectionObserver((entries) => {
			for (const e of entries) {
				if (!e.isIntersecting) continue;
				const canvas = e.target as HTMLCanvasElement;
				observer?.unobserve(canvas);
				void renderPage(pdf, Number(canvas.dataset.page), canvas, canvas.clientWidth || 700);
			}
		}, { rootMargin: "400px" });
		for (let i = 0; i < pdf.numPages; i++) {
			const card = grid.createDiv({ cls: "unbox-page" });
			const canvas = card.createEl("canvas", { attr: { "data-page": String(i + 1) } });
			card.createDiv({ cls: "unbox-page-label", text: `Page ${i + 1}` });
			if (c.edit) {
				card.setAttribute("role", "button");
				card.setAttribute("tabindex", "0");
				card.setAttribute("aria-label", `Page ${i + 1} of ${pages}`);
				card.createDiv({ cls: "unbox-page-hint", text: "Click where the text goes" });
				card.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); select(i); } });
				card.addEventListener("click", (ev) => {
					if (placing && i === selected) {
						setPlacing(false);
						const r = canvas.getBoundingClientRect();
						const fx = (ev.clientX - r.left) / r.width;
						const fy = (ev.clientY - r.top) / r.height;
						new TextPrompt(c.app, (text) => void apply((b) => addText(b, i, fx, fy, text))).open();
						return;
					}
					select(i);
				});
			}
			observer.observe(canvas);
		}
		if (c.edit) select(selected);
	};

	const apply = async (op: (b: Uint8Array) => Promise<Uint8Array>, after?: (n: number) => number) => {
		try {
			c.status("busy");
			const next = await op(bytes);
			undo.push(bytes);
			bytes = next;
			if (after) selected = after(selected);
			await c.save(bytes);
			c.status("saved");
			await draw();
		} catch (e) {
			c.status("error");
			new Notice(e instanceof Error ? e.message : String(e));
		}
	};

	if (bar) {
		// the shared toolbar order: history, insert, edit, delete, then the status
		const back = button(group(bar), "undo-2", "Undo", async () => {
			const prev = undo.pop();
			if (!prev) return;
			bytes = prev;
			c.status("busy");
			await c.save(bytes);
			c.status("saved", `Undone ${stamp()}`);
			await draw();
		});
		const add = group(bar);
		button(add, "file-plus-2", "Add a blank page after this one", () => apply((b) => addBlank(b, selected + 1), (s) => s + 1));
		button(add, "file-input", "Insert pages from another PDF", () => new PdfPicker(c.app, c.file, (f) => {
			void c.app.vault.readBinary(f).then((other) => apply((b) => insertPdf(b, new Uint8Array(other), selected + 1), (s) => s + 1));
		}).open());
		button(add, "copy", "Duplicate page", () => apply((b) => duplicatePage(b, selected), (s) => s + 1));
		const turn = group(bar);
		button(turn, "rotate-ccw", "Rotate left", () => apply((b) => rotatePage(b, selected, -90)));
		button(turn, "rotate-cw", "Rotate right", () => apply((b) => rotatePage(b, selected, 90)));
		const order = group(bar);
		const up = button(order, "arrow-up", "Move page up", () => apply((b) => movePage(b, selected, selected - 1), (s) => s - 1));
		const down = button(order, "arrow-down", "Move page down", () => apply((b) => movePage(b, selected, selected + 1), (s) => s + 1));
		const text = button(group(bar), "type", "Add text", () => setPlacing(!placing), { text: "Text", toggle: true });
		const del = button(group(bar), "trash-2", "Delete page", () => apply((b) => removePage(b, selected)), { warning: true });
		dockStatus(c, bar);
		refresh = () => {
			up.disabled = selected <= 0;
			down.disabled = selected >= pages - 1;
			del.disabled = pages <= 1;
			back.disabled = undo.length === 0;
			text.toggleClass("is-active", placing);
			text.setAttribute("aria-pressed", String(placing));
		};
		c.owner.registerDomEvent(c.body.doc, "keydown", (ev) => { if (ev.key === "Escape" && placing) setPlacing(false); });
	}
	await draw();
}
