import { type App, Component, type TFile, setIcon } from "obsidian";
import { gunzip, listTar, listZip, previewEntry, readEntry, type Entry } from "./containers.ts";
import { aiffToWav, officeContent, parseCsv, parseGeo, type Table } from "./extract.ts";
import { type Kind, kindOf, langOf, sectionsOf } from "./formats.ts";
import { type Detected, decodeText, hexDump, looksText, sniff, strings } from "./sniff.ts";
import { type Ctx, showStatus } from "./ctx.ts";
import { applyPalette, settings } from "./prefs.ts";
import { textEditor } from "./text.ts";

const MODEL_EXTS = new Set(["obj", "stl", "ply", "fbx", "dae", "3ds"]);
const WRITABLE_SHEETS = new Set(["xlsx", "xlsm", "xls", "ods"]);
const canParseModel = (ext: string) => MODEL_EXTS.has(ext);

const MAX_READ = 64 * 1024 * 1024;
const MAX_TEXT = 200_000;
const MAX_ROWS = 1000;
const ISSUES = "https://github.com/th3r-dev/bucket-sort/issues/new";
const AUDIO = new Set(["aif", "aiff", "wma", "mp3", "wav", "flac", "ogg", "m4a", "opus", "mid"]);
const STREAMED: Kind[] = ["media", "image"];

export type Mode = "preview" | "edit";
const modes = new Map<string, Mode>();
const SAVE_DELAY = 600;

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

function showText(c: Ctx, text: string, lang: string): void {
	const truncated = text.length > MAX_TEXT;
	const shown = truncated ? text.slice(0, MAX_TEXT) : text;
	if (truncated) note(c.body, `Showing the first ${MAX_TEXT.toLocaleString()} of ${text.length.toLocaleString()} characters, so this file can't be edited here.`, c.edit);
	const el = c.body.createDiv({ cls: "bucket-sort-code" });
	const foot = settings.lineNumbers || c.edit ? c.body.createDiv({ cls: "bucket-sort-textbar" }) : undefined;
	const counts = settings.lineNumbers ? foot?.createSpan() : undefined;
	if (foot && c.edit && !truncated) {
		foot.createDiv({ cls: "bucket-sort-spacer" });
		foot.appendChild(c.statusEl);
		c.status("idle");
	}
	let timer = 0;
	const editable = c.edit && !truncated;
	const describe = () => counts?.setText(`${editor.view.state.doc.lines.toLocaleString()} lines · ${editor.view.state.doc.length.toLocaleString()} characters${truncated ? " shown" : ""}`);
	const editor = textEditor(el, shown, lang, editable, editable ? (t) => {
		describe();
		c.status("dirty");
		window.clearTimeout(timer);
		timer = window.setTimeout(() => { timer = 0; void c.save(t).then(() => c.status("saved"), () => c.status("error")); }, SAVE_DELAY);
	} : undefined);
	describe();
	c.owner.register(() => {
		if (timer) { window.clearTimeout(timer); void c.save(editor.text()); }
		editor.view.destroy();
	});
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

const RENDERERS: Record<Kind, (c: Ctx) => Promise<void> | void> = {
	auto: (c) => (looksText(c.bytes) ? showText(c, decodeText(c.bytes), langOf(c.ext)) : showBinary(c)),

	csv: (c) => (c.edit ? showText(c, decodeText(c.bytes), "generic") : showTable(c.body, parseCsv(decodeText(c.bytes)))),

	html: (c) => {
		if (c.edit) return showText(c, decodeText(c.bytes), "html");
		const frame = c.body.createEl("iframe", { cls: "bucket-sort-frame" });
		frame.setAttribute("sandbox", "");
		const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:">`;
		frame.srcdoc = csp + decodeText(c.bytes);
	},

	image: (c) => {
		const img = c.body.createEl("img", { cls: "bucket-sort-image" });
		fallbackOnError(c, img, c.detected?.label ?? `.${c.ext} images`);
		img.src = c.app.vault.getResourcePath(c.file);
	},

	raster: async (c) => {
		const image = (await import("./three.ts")).decodeRaster(c.bytes, c.ext);
		const canvas = c.body.createEl("canvas", { cls: "bucket-sort-image" });
		canvas.width = image.width;
		canvas.height = image.height;
		canvas.getContext("2d")?.putImageData(image, 0, 0);
		note(c.body, `${image.width} × ${image.height} px`);
	},

	media: async (c) => {
		if (!c.detected && c.bytes.length && looksText(c.bytes)) return RENDERERS.auto(c);
		const audio = AUDIO.has(c.ext) || /audio/i.test(c.detected?.label ?? "");
		if (audio && c.bytes.length) {
			const wave = c.body.createDiv();
			try { await (await import("./wave.ts")).showWave({ ...c, body: wave }, c.bytes); return; } catch { wave.remove(); }
		}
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

	model: async (c) => {
		if (looksText(c.bytes) && !canParseModel(c.ext)) return RENDERERS.auto(c);
		const stage = c.body.createDiv({ cls: "bucket-sort-stage" });
		const stats = (await import("./three.ts")).showModel(stage, c.bytes, canParseModel(c.ext) ? c.ext : "fbx", c.owner);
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
		showText({ ...c, body: src }, text, "xml");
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
		return looksText(data) ? showText({ ...c, edit: false }, decodeText(data), langOf(inner)) : showBinary(c, data);
	},

	pdf: async (c) => {
		const pdf = await import("./pdfview.ts");
		return c.ext === "pdf" && !c.embed ? pdf.showPdfEditor(c) : pdf.showFirstPage(c);
	},

	sheet: async (c) => (await import("./sheet.ts")).showSheet(c),

	word: async (c) => (c.embed ? RENDERERS.zip(c) : (await import("./docx.ts")).showDocx(c)),
};

function editable(kind: Kind, ext: string, bytes: Uint8Array): boolean {
	if (kind === "sheet") return WRITABLE_SHEETS.has(ext);
	if (kind === "pdf") return ext === "pdf";
	if (kind === "word" || kind === "csv" || kind === "html") return true;
	if (kind === "auto") return looksText(bytes) && !(bytes[0] === 0xff && bytes[1] === 0xfe) && !(bytes[0] === 0xfe && bytes[1] === 0xff);
	return false;
}

function modeSwitch(el: HTMLElement, mode: Mode, pick: (m: Mode) => void): void {
	const group = el.createDiv({ cls: "bucket-sort-modes", attr: { role: "group", "aria-label": "Mode" } });
	for (const [m, icon, label] of [["preview", "eye", "Preview"], ["edit", "pencil", "Edit"]] as const) {
		const b = group.createEl("button", { cls: `bucket-sort-mode${m === mode ? " is-active" : ""}`, attr: { type: "button", "aria-pressed": String(m === mode) } });
		setIcon(b.createSpan(), icon);
		b.createSpan({ text: label });
		b.addEventListener("click", () => { if (m !== mode) pick(m); });
	}
}

export async function render(app: App, file: TFile, el: HTMLElement, owner: Component, embed: boolean, redraw?: () => void): Promise<void> {
	el.empty();
	el.addClass("bucket-sort", embed ? "is-embed" : "is-view");
	applyPalette(el);
	const head = el.createDiv({ cls: "bucket-sort-head" });
	const body = el.createDiv({ cls: "bucket-sort-body" });
	const ext = file.extension.toLowerCase();
	const big = file.stat.size > MAX_READ;
	const bytes = big ? new Uint8Array() : new Uint8Array(await app.vault.readBinary(file));
	const detected = sniff(bytes);
	header(head, file, detected);
	const own = kindOf(ext);
	let kind: Kind = detected?.kind ?? own;
	if ((own === "model" && canParseModel(ext)) || own === "sheet" || own === "word") kind = own;
	if (big && !STREAMED.includes(kind)) {
		note(body, `The file is ${formatSize(file.stat.size)}. Files over ${formatSize(MAX_READ)} are not read, so only the format details are shown.`);
		return;
	}
	const canEdit = !embed && editable(kind, ext, bytes);
	const mode: Mode = canEdit ? (modes.get(file.path) ?? (kind === "pdf" ? "edit" : "preview")) : "preview";
	const statusEl = head.createSpan({ cls: "bucket-sort-status", attr: { "aria-live": "polite" } });
	if (canEdit && redraw) modeSwitch(head, mode, (m) => { modes.set(file.path, m); redraw(); });
	const c: Ctx = {
		app, file, ext, bytes, body, owner, detected, embed,
		edit: mode === "edit",
		save: async (data) => {
			if (typeof data === "string") await app.vault.modify(file, data);
			else await app.vault.modifyBinary(file, data.slice().buffer);
		},
		statusEl,
		status: (state, text) => showStatus(statusEl, state, text),
	};
	try {
		await RENDERERS[kind](c);
	} catch (e) {
		body.empty();
		note(body, `Could not open this as ${detected?.label ?? `.${ext}`}: ${e instanceof Error ? e.message : String(e)}`, true);
		showBinary(c);
	}
}

export class Preview extends Component {
	private current?: Component;
	constructor(private app: App, private file: TFile, private el: HTMLElement, private embed: boolean) { super(); }
	onload(): void { void this.draw(); }
	async draw(): Promise<void> {
		if (this.current) this.removeChild(this.current);
		const inner = this.addChild(new Component());
		this.current = inner;
		await render(this.app, this.file, this.el, inner, this.embed, () => void this.draw());
	}
}
