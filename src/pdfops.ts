import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";

const A4: [number, number] = [595.28, 841.89];

async function edit(bytes: Uint8Array, change: (doc: PDFDocument) => void | Promise<void>): Promise<Uint8Array> {
	const doc = await PDFDocument.load(bytes);
	await change(doc);
	return doc.save();
}

export async function blankPdf(): Promise<Uint8Array> {
	const doc = await PDFDocument.create();
	doc.addPage(A4);
	return doc.save();
}

export async function pageCount(bytes: Uint8Array): Promise<number> {
	return (await PDFDocument.load(bytes)).getPageCount();
}

export const addBlank = (bytes: Uint8Array, at: number) => edit(bytes, (doc) => {
	const ref = doc.getPages()[Math.max(0, Math.min(at - 1, doc.getPageCount() - 1))];
	const size = ref ? [ref.getWidth(), ref.getHeight()] as [number, number] : A4;
	doc.insertPage(Math.min(at, doc.getPageCount()), size);
});

export const removePage = (bytes: Uint8Array, index: number) => edit(bytes, (doc) => {
	if (doc.getPageCount() <= 1) throw new Error("A PDF needs at least one page");
	doc.removePage(index);
});

export const rotatePage = (bytes: Uint8Array, index: number, by: number) => edit(bytes, (doc) => {
	const page = doc.getPage(index);
	page.setRotation(degrees((((page.getRotation().angle + by) % 360) + 360) % 360));
});

export const movePage = (bytes: Uint8Array, from: number, to: number) => edit(bytes, async (doc) => {
	if (to < 0 || to >= doc.getPageCount() || from === to) return;
	const [copy] = await doc.copyPages(doc, [from]);
	doc.removePage(from);
	doc.insertPage(to, copy);
});

export const duplicatePage = (bytes: Uint8Array, index: number) => edit(bytes, async (doc) => {
	const [copy] = await doc.copyPages(doc, [index]);
	doc.insertPage(index + 1, copy);
});

export const insertPdf = (bytes: Uint8Array, other: Uint8Array, at: number) => edit(bytes, async (doc) => {
	const src = await PDFDocument.load(other);
	const pages = await doc.copyPages(src, src.getPageIndices());
	pages.forEach((p, i) => doc.insertPage(Math.min(at + i, doc.getPageCount()), p));
});

export const addText = (bytes: Uint8Array, index: number, fx: number, fy: number, text: string, size = 14) => edit(bytes, async (doc) => {
	const page = doc.getPage(index);
	const font = await doc.embedFont(StandardFonts.Helvetica);
	if (page.getRotation().angle !== 0) throw new Error("Turn the page back to upright before adding text");
	page.drawText(text, { x: fx * page.getWidth(), y: (1 - fy) * page.getHeight() - size, size, font, color: rgb(0.13, 0.13, 0.16) });
});

export function isSigned(bytes: Uint8Array): boolean {
	const text = new TextDecoder("latin1").decode(bytes);
	return /\/ByteRange\s*\[/.test(text) && /\/Type\s*\/Sig\b/.test(text);
}
