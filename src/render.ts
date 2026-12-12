import { type App, Component, MarkdownRenderer, type TFile, loadPdfJs } from "obsidian";
import { gunzip, listTar, listZip, previewEntry, readEntry, type Entry } from "./containers.ts";
import { aiffToWav, officeContent, parseCsv, parseGeo, type Table } from "./extract.ts";
import { type Kind, kindOf, langOf, sectionsOf } from "./formats.ts";
import { type Detected, decodeText, hexDump, looksText, sniff, strings } from "./sniff.ts";
import { canParseModel, decodeRaster, showModel } from "./three.ts";

const MAX_READ = 64 * 1024 * 1024;
const MAX_TEXT = 200_000;
const MAX_ROWS = 1000;
const ISSUES = "https://github.com/th3r-dev/bucket-sort/issues/new";
const AUDIO = new Set(["aif", "aiff", "wma", "mp3", "wav", "flac", "ogg", "m4a", "mid"]);
const STREAMED: Kind[] = ["media", "image"];

interface Ctx {
	app: App;
	file: TFile;
	ext: string;
	bytes: Uint8Array;
	body: HTMLElement;
	owner: Component;
	detected?: Detected;
}

export function formatSize(n: number): string {
	const units = ["B", "KB", "MB", "GB", "TB"];
	let i = 0;
	while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
	return `${i ? n.toFixed(1) : n} ${units[i]}`;
}

function header(el: HTMLElement, file: TFile, detected?: Detected): void {
	const sections = sectionsOf(file.name);
	el.createSpan({ cls: "bucket-sort-name", text: file.name });
	el.createSpan({ cls: "bucket-sort-tag", text: sections.length ? sections.join(" / ") : "Not in the common formats list" });
	el.createSpan({ cls: "bucket-sort-tag", text: formatSize(file.stat.size) });
	if (detected) el.createSpan({ cls: "bucket-sort-tag", text: `Looks like: ${detected.label}` });
	const links = el.createSpan({ cls: "bucket-sort-links" });
	const ext = file.extension.toLowerCase();
	links.createEl("a", { text: `About .${ext}`, href: `https://fileinfo.com/extension/${encodeURIComponent(ext)}` });
	const issue = new URLSearchParams({
		title: `Preview for .${ext}`,
		body: `Format: .${ext}\nSection: ${sections.join(", ") || "-"}\nDetected: ${detected?.label ?? "-"}\nSize: ${formatSize(file.stat.size)}\n\nWhat should the preview show?\n`,
	});
	links.createEl("a", { text: "Suggest a better preview", href: `${ISSUES}?${issue.toString()}` });
}

function note(el: HTMLElement, text: string, warn = false): void {
	el.createDiv({ cls: `bucket-sort-note${warn ? " is-warning" : ""}`, text });
}

async function showText(c: Ctx, text: string, lang: string): Promise<void> {
	const shown = text.length > MAX_TEXT ? text.slice(0, MAX_TEXT) : text;
	if (shown !== text) note(c.body, `Showing the first ${MAX_TEXT.toLocaleString()} of ${text.length.toLocaleString()} characters.`);
	const ticks = "`".repeat(Math.max(3, ...[...shown.matchAll(/`+/g)].map((m) => m[0].length + 1)));
	const el = c.body.createDiv({ cls: "bucket-sort-code" });
	await MarkdownRenderer.render(c.app, `${ticks}${lang}\n${shown}\n${ticks}`, el, c.file.path, c.owner);
}

function showBinary(c: Ctx, bytes = c.bytes): void {
	note(c.body, "There is no viewer for this format yet. This is what the file holds.");
	const found = strings(bytes);
	const text = c.body.createEl("details", { cls: "bucket-sort-details" });
	text.open = found.length > 0;
	text.createEl("summary", { text: `Text found in the file (${found.length})` });
	text.createEl("pre", { text: found.join("\n") || "None" });
	const hex = c.body.createEl("details", { cls: "bucket-sort-details" });
	hex.open = found.length === 0;
	hex.createEl("summary", { text: "First 256 bytes" });
	hex.createEl("pre", { text: hexDump(bytes) });
}

function showTable(el: HTMLElement, rows: Table): void {
	if (!rows.length) { note(el, "The table is empty."); return; }
	if (rows.length > MAX_ROWS + 1) note(el, `Showing ${MAX_ROWS.toLocaleString()} of ${(rows.length - 1).toLocaleString()} rows.`);
	const wrap = el.createDiv({ cls: "bucket-sort-table" });
	const table = wrap.createEl("table");
	const head = table.createEl("thead").createEl("tr");
	for (const cell of rows[0]) head.createEl("th", { text: cell });
	const body = table.createEl("tbody");
	for (const row of rows.slice(1, MAX_ROWS + 1)) {
		const tr = body.createEl("tr");
		for (const cell of row) tr.createEl("td", { text: cell });
	}
}

function showEntries(el: HTMLElement, entries: Entry[], open: boolean): void {
	const details = el.createEl("details", { cls: "bucket-sort-details" });
	details.open = open;
	const files = entries.filter((e) => !e.name.endsWith("/"));
	const total = files.reduce((n, e) => n + e.size, 0);
	details.createEl("summary", { text: `${files.length.toLocaleString()} files inside, ${formatSize(total)} unpacked` });
	showTable(details, [["Name", "Size"], ...files.map((e) => [e.name, formatSize(e.size)])]);
}

function objectUrl(owner: Component, bytes: Uint8Array, type = ""): string {
	const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type }));
	owner.register(() => URL.revokeObjectURL(url));
	return url;
}

function fallbackOnError(c: Ctx, el: HTMLElement, what: string): void {
	el.addEventListener("error", () => {
		c.body.empty();
		note(c.body, `This app can't play or show ${what}.`, true);
		showBinary(c);
	}, { once: true });
}

interface PdfPage { getViewport(o: { scale: number }): { width: number; height: number }; render(o: object): { promise: Promise<void> } }
interface PdfJs { getDocument(o: { data: Uint8Array }): { promise: Promise<{ numPages: number; getPage(n: number): Promise<PdfPage> }> } }

const RENDERERS: Record<Kind, (c: Ctx) => Promise<void> | void> = {
	auto: async (c) => (looksText(c.bytes) ? showText(c, decodeText(c.bytes), langOf(c.ext)) : showBinary(c)),

	csv: (c) => showTable(c.body, parseCsv(decodeText(c.bytes))),

	html: async (c) => {
		const frame = c.body.createEl("iframe", { cls: "bucket-sort-frame" });
		frame.setAttribute("sandbox", "");
		const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:">`;
		frame.srcdoc = csp + decodeText(c.bytes);
		const src = c.body.createEl("details", { cls: "bucket-sort-details" });
		src.createEl("summary", { text: "Source" });
		await showText({ ...c, body: src }, decodeText(c.bytes), "html");
	},

	image: (c) => {
		const img = c.body.createEl("img", { cls: "bucket-sort-image" });
		fallbackOnError(c, img, c.detected?.label ?? `.${c.ext} images`);
		img.src = c.app.vault.getResourcePath(c.file);
	},

	raster: (c) => {
		const image = decodeRaster(c.bytes, c.ext);
		const canvas = c.body.createEl("canvas", { cls: "bucket-sort-image" });
		canvas.width = image.width;
		canvas.height = image.height;
		canvas.getContext("2d")?.putImageData(image, 0, 0);
		note(c.body, `${image.width} × ${image.height} px`);
	},

	media: (c) => {
		if (!c.detected && c.bytes.length && looksText(c.bytes)) return RENDERERS.auto(c);
		const audio = AUDIO.has(c.ext) || /audio/i.test(c.detected?.label ?? "");
		const el = c.body.createEl(audio ? "audio" : "video", { cls: "bucket-sort-media" });
		el.controls = true;
		el.preload = "metadata";
		fallbackOnError(c, el, c.detected?.label ?? `.${c.ext} files`);
		const wav = c.detected?.label === "AIFF audio" ? aiffToWav(c.bytes) : undefined;
		if (wav) note(c.body, "AIFF converted to WAV for playback.");
		el.src = wav ? objectUrl(c.owner, wav, "audio/wav") : c.app.vault.getResourcePath(c.file);
	},

	font: async (c) => {
		const family = `bucket-sort-${Math.random().toString(36).slice(2)}`;
		const face = new FontFace(family, c.bytes.slice().buffer);
		await face.load();
		const fonts = c.body.doc.fonts;
		fonts.add(face);
		c.owner.register(() => fonts.delete(face));
		const box = c.body.createDiv({ cls: "bucket-sort-font" });
		box.style.setProperty("--bucket-sort-family", `"${family}"`);
		for (const [size, text] of [[48, "Aa Bb Cc"], [28, "The quick brown fox jumps over the lazy dog"], [18, "ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789 !?&@"], [14, "Sphinx of black quartz, judge my vow."]] as const) {
			box.createDiv({ text, cls: `bucket-sort-font-${size}` });
		}
	},

	model: (c) => {
		if (looksText(c.bytes) && !canParseModel(c.ext)) return RENDERERS.auto(c);
		const stage = c.body.createDiv({ cls: "bucket-sort-stage" });
		const stats = showModel(stage, c.bytes, canParseModel(c.ext) ? c.ext : "fbx", c.owner);
		note(c.body, `${stats} · drag to turn, scroll to zoom`);
	},

	geo: async (c) => {
		const text = decodeText(c.bytes);
		const geo = parseGeo(text);
		const all = [...geo.tracks.flat(), ...geo.points];
		if (all.length) {
			const project = ([lon, lat]: [number, number]): [number, number] => [lon, -Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * (180 / Math.PI)];
			const xy = all.map(project);
			const [minX, maxX] = [Math.min(...xy.map((p) => p[0])), Math.max(...xy.map((p) => p[0]))];
			const [minY, maxY] = [Math.min(...xy.map((p) => p[1])), Math.max(...xy.map((p) => p[1]))];
			const pad = Math.max(maxX - minX, maxY - minY, 1e-6) * 0.05;
			const svg = c.body.createSvg("svg", { cls: "bucket-sort-map", attr: { viewBox: `${minX - pad} ${minY - pad} ${maxX - minX + 2 * pad} ${maxY - minY + 2 * pad}`, preserveAspectRatio: "xMidYMid meet" } });
			for (const t of geo.tracks) svg.createSvg("polyline", { attr: { points: t.map(project).join(" "), "vector-effect": "non-scaling-stroke" } });
			for (const p of geo.points.slice(0, 5000)) {
				const [x, y] = project(p);
				svg.createSvg("circle", { attr: { cx: x, cy: y, r: pad / 8 } });
			}
			note(c.body, `${geo.tracks.length} tracks, ${geo.tracks.reduce((n, t) => n + t.length, 0).toLocaleString()} track points, ${geo.points.length.toLocaleString()} points`);
		} else note(c.body, "No coordinates found.");
		const src = c.body.createEl("details", { cls: "bucket-sort-details" });
		src.createEl("summary", { text: "Source" });
		await showText({ ...c, body: src }, text, "xml");
	},

	zip: async (c) => {
		const zip = listZip(c.bytes);
		const preview = previewEntry(zip.entries);
		if (preview) c.body.createEl("img", { cls: "bucket-sort-image", attr: { src: objectUrl(c.owner, await readEntry(zip, preview)) } });
		const content = await officeContent(zip).catch(() => undefined);
		if (content && "text" in content) {
			const doc = c.body.createDiv({ cls: "bucket-sort-doc" });
			for (const p of content.text.slice(0, 5000)) doc.createEl("p", { text: p });
		} else if (content) showTable(c.body, content.table);
		showEntries(c.body, zip.entries, !content && !preview);
	},

	archive: async (c) => {
		const gz = c.bytes[0] === 0x1f && c.bytes[1] === 0x8b;
		const data = gz ? await gunzip(c.bytes) : c.bytes;
		if (gz) note(c.body, `Gzip: ${formatSize(c.bytes.length)} packed, ${formatSize(data.length)} unpacked.`);
		const tar = listTar(data);
		if (tar.length) return showEntries(c.body, tar, true);
		const inner = c.file.name.replace(/\.gz$/i, "").split(".").pop() ?? "";
		return looksText(data) ? showText(c, decodeText(data), langOf(inner)) : showBinary(c, data);
	},

	pdf: async (c) => {
		const pdfjs = (await loadPdfJs()) as PdfJs;
		const doc = await pdfjs.getDocument({ data: c.bytes.slice() }).promise;
		const page = await doc.getPage(1);
		const viewport = page.getViewport({ scale: 1.5 });
		const canvas = c.body.createEl("canvas", { cls: "bucket-sort-image" });
		canvas.width = viewport.width;
		canvas.height = viewport.height;
		await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
		note(c.body, `Page 1 of ${doc.numPages}`);
	},
};

export async function render(app: App, file: TFile, el: HTMLElement, owner: Component, embed: boolean): Promise<void> {
	el.empty();
	el.addClass("bucket-sort", embed ? "is-embed" : "is-view");
	const head = el.createDiv({ cls: "bucket-sort-head" });
	const body = el.createDiv({ cls: "bucket-sort-body" });
	const ext = file.extension.toLowerCase();
	const big = file.stat.size > MAX_READ;
	const bytes = big ? new Uint8Array() : new Uint8Array(await app.vault.readBinary(file));
	const detected = sniff(bytes);
	header(head, file, detected);
	const own = kindOf(ext);
	let kind: Kind = detected?.kind ?? own;
	if (own === "model" && canParseModel(ext)) kind = "model";
	if (big && !STREAMED.includes(kind)) {
		note(body, `The file is ${formatSize(file.stat.size)}. Files over ${formatSize(MAX_READ)} are not read, so only the format details are shown.`);
		return;
	}
	const c: Ctx = { app, file, ext, bytes, body, owner, detected };
	try {
		await RENDERERS[kind](c);
	} catch (e) {
		body.empty();
		note(body, `Could not open this as ${detected?.label ?? `.${ext}`}: ${e instanceof Error ? e.message : String(e)}`, true);
		showBinary(c);
	}
}

export class Preview extends Component {
	constructor(private app: App, private file: TFile, private el: HTMLElement, private embed: boolean) { super(); }
	onload(): void { void render(this.app, this.file, this.el, this, this.embed); }
}
