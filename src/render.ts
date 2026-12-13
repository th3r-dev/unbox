import { type App, Component, Menu, Scope, type TFile, setIcon } from "obsidian";
import { gunzip, listTar, listZip, previewEntry, readEntry, type Entry } from "./containers.ts";
import { aiffToWav, officeContent, parseCsv, parseGeo, type Table } from "./extract.ts";
import { type Kind, kindOf, langOf, mimeOf, sectionsOf } from "./formats.ts";
import { type Detected, decodeText, hexDump, looksText, sniff, strings } from "./sniff.ts";
import { type Ctx, showStatus, track } from "./ctx.ts";
import { applyPalette, applyTheme, settings } from "./prefs.ts";
import { textEditor } from "./text.ts";

const MODEL_EXTS = new Set(["obj", "stl", "ply", "fbx", "dae", "3ds"]);
const WRITABLE_SHEETS = new Set(["xlsx", "xlsm", "xls", "ods"]);
const canParseModel = (ext: string) => MODEL_EXTS.has(ext);

const MAX_READ = 64 * 1024 * 1024;
const MAX_TEXT = 200_000;
const MAX_ROWS = 1000;
export const REPO = "https://github.com/th3r-dev/unbox";
export const ISSUES = `${REPO}/issues/new`;
const AUDIO = new Set(["aif", "aiff", "wma", "mp3", "wav", "flac", "ogg", "m4a", "opus", "mid"]);
const STREAMED: Kind[] = ["media", "image"];
const PLAYS_IN_OBSIDIAN = "This plays in Obsidian. A shared page can't carry the audio or video, so it shows a still.";

export type Mode = "preview" | "edit";
const modes = new Map<string, Mode>();
const SAVE_DELAY = 600;
const live = new Set<Preview>();

/** Every unbox tab and embed on screen, so a setting change can reach all of them. */
export function previews(): Preview[] {
	return [...live];
}

export function formatSize(n: number): string {
	const units = ["B", "KB", "MB", "GB", "TB"];
	let i = 0;
	while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
	return `${i ? n.toFixed(1) : n} ${units[i]}`;
}

/**
 * One row: the name, then the kind and size in quiet text, then (at the end) the mode switch and a
 * menu with the rarely used links. The content type shows only when it overrode the extension.
 * Returns the end group, where the mode switch goes.
 */
function header(el: HTMLElement, file: TFile, sections: string[], detected: Detected | undefined, readAs: boolean): HTMLElement {
	const ext = file.extension.toLowerCase();
	el.createSpan({ cls: "unbox-name", text: file.name, attr: { title: file.path } });
	const kind = sections.length ? sections.map((s) => s.replace(/ Files$/, "")).join(" / ") : "Other";
	const meta = el.createSpan({ cls: "unbox-meta" });
	meta.createSpan({ text: kind });
	meta.createSpan({ cls: "unbox-size", text: ` · ${formatSize(file.stat.size)}` });
	if (readAs && detected) {
		const warn = el.createSpan({ cls: "unbox-read-as" });
		setIcon(warn.createSpan({ attr: { "aria-hidden": "true" } }), "alert-triangle");
		warn.createSpan({ text: `Read as ${detected.label}` });
	}
	const end = el.createDiv({ cls: "unbox-head-end" });
	const issue = new URLSearchParams({
		title: `Preview for .${ext}`,
		body: `Format: .${ext}\nSection: ${sections.join(", ") || "-"}\nDetected: ${detected?.label ?? "-"}\nSize: ${formatSize(file.stat.size)}\n\nWhat should the preview show?\n`,
	});
	const more = end.createEl("button", { cls: "clickable-icon unbox-more", attr: { type: "button", "aria-label": `About .${ext}, suggest a better preview` } });
	setIcon(more, "info");
	more.addEventListener("click", () => {
		const menu = new Menu();
		if (detected) menu.addItem((i) => i.setTitle(`Content: ${detected.label}`).setIcon("file-search").setDisabled(true));
		menu.addItem((i) => i.setTitle(`About .${ext}`).setIcon("info").onClick(() => window.open(`https://fileinfo.com/extension/${encodeURIComponent(ext)}`)));
		menu.addItem((i) => i.setTitle("Suggest a better preview").setIcon("message-square-plus").onClick(() => window.open(`${ISSUES}?${issue.toString()}`)));
		const r = more.getBoundingClientRect();
		menu.showAtPosition({ x: r.left, y: r.bottom + 4 });
	});
	return end;
}

function note(el: HTMLElement, text: string, warn = false): void {
	el.createDiv({ cls: `unbox-note${warn ? " is-warning" : ""}`, text });
}

function showText(c: Ctx, text: string, lang: string): void {
	const truncated = text.length > MAX_TEXT;
	const shown = truncated ? text.slice(0, MAX_TEXT) : text;
	if (truncated) note(c.body, `Showing the first ${MAX_TEXT.toLocaleString()} of ${text.length.toLocaleString()} characters, so this file can't be edited here.`, c.edit);
	const el = c.body.createDiv({ cls: "unbox-code" });
	const foot = settings.lineNumbers || c.edit ? c.body.createDiv({ cls: "unbox-textbar" }) : undefined;
	const counts = settings.lineNumbers ? foot?.createSpan() : undefined;
	if (foot && c.edit && !truncated) {
		foot.createDiv({ cls: "unbox-spacer" });
		foot.appendChild(c.statusEl);
		c.status("idle");
	}
	const editable = c.edit && !truncated;
	const describe = () => counts?.setText(`${editor.view.state.doc.lines.toLocaleString()} lines · ${editor.view.state.doc.length.toLocaleString()} characters${truncated ? " shown" : ""}`);
	// registered before the tracker, so the editor is destroyed after the tracker's save on close
	c.owner.register(() => editor.view.destroy());
	const saves = editable ? track(c, () => Promise.resolve(editor.text()), SAVE_DELAY) : undefined;
	const editor = textEditor(el, shown, lang, editable, saves ? () => { describe(); saves.changed(); } : undefined);
	describe();
}

function showBinary(c: Ctx, bytes = c.bytes): void {
	note(c.body, "There is no viewer for this format yet. This is what the file holds.");
	const found = strings(bytes);
	const text = c.body.createEl("details", { cls: "unbox-details" });
	text.open = found.length > 0;
	text.createEl("summary", { text: `Text found in the file (${found.length})` });
	text.createEl("pre", { text: found.join("\n") || "None" });
	const hex = c.body.createEl("details", { cls: "unbox-details" });
	hex.open = found.length === 0;
	hex.createEl("summary", { text: "First 256 bytes" });
	hex.createEl("pre", { text: hexDump(bytes) });
}

function showTable(el: HTMLElement, rows: Table): void {
	if (!rows.length) { note(el, "The table is empty."); return; }
	if (rows.length > MAX_ROWS + 1) note(el, `Showing ${MAX_ROWS.toLocaleString()} of ${(rows.length - 1).toLocaleString()} rows.`);
	const wrap = el.createDiv({ cls: "unbox-table" });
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
	const details = el.createEl("details", { cls: "unbox-details" });
	details.open = open;
	const files = entries.filter((e) => !e.name.endsWith("/"));
	const total = files.reduce((n, e) => n + e.size, 0);
	details.createEl("summary", { text: `${files.length.toLocaleString()} files inside, ${formatSize(total)} unpacked` });
	showTable(details, [["Name", "Size"], ...files.map((e) => [e.name, formatSize(e.size)])]);
}

function objectUrl(owner: Component, data: Uint8Array | Blob, type = ""): string {
	const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data as Uint8Array<ArrayBuffer>], { type }));
	owner.register(() => URL.revokeObjectURL(url));
	return url;
}

interface Still { mtime: number; src: string; text?: string }
const stills = new Map<string, Still>();
const MAX_STILLS = 40;

function placeStill(c: Ctx, s: Still): void {
	c.body.querySelectorAll(":scope > .unbox-still").forEach((e) => e.remove());
	c.body.prepend(c.body.createEl("img", { cls: "unbox-still", attr: { alt: `${c.file.name}, still image`, src: s.src } }));
	if (s.text) c.body.prepend(c.body.createDiv({ cls: "unbox-note unbox-still", text: s.text }));
}

function still(c: Ctx, source: HTMLCanvasElement, text?: string): void {
	if (!c.embed || !source.width || !source.height) return;
	let src: string;
	try { src = source.toDataURL("image/png"); } catch { return; }
	const s = { mtime: c.file.stat.mtime, src, text };
	stills.delete(c.file.path);
	stills.set(c.file.path, s);
	if (stills.size > MAX_STILLS) stills.delete(stills.keys().next().value as string);
	placeStill(c, s);
}

function stillFrom(c: Ctx, el: HTMLImageElement | HTMLVideoElement, text?: string): void {
	const w = el instanceof HTMLVideoElement ? el.videoWidth : el.naturalWidth;
	const h = el instanceof HTMLVideoElement ? el.videoHeight : el.naturalHeight;
	if (!w || !h) return;
	const canvas = createEl("canvas");
	canvas.width = w;
	canvas.height = h;
	canvas.getContext("2d")?.drawImage(el, 0, 0);
	still(c, canvas, text);
}

function source(c: Ctx): string {
	return c.embed ? objectUrl(c.owner, c.bytes, mimeOf(c.file.name)) : c.app.vault.getResourcePath(c.file);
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
		const frame = c.body.createEl("iframe", { cls: "unbox-frame" });
		frame.setAttribute("sandbox", "");
		const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:">`;
		frame.srcdoc = csp + decodeText(c.bytes);
	},

	image: async (c) => {
		const img = c.body.createEl("img", { cls: "unbox-image unbox-live" });
		fallbackOnError(c, img, c.detected?.label ?? `.${c.ext} images`);
		img.src = c.embed && c.bytes.length ? source(c) : c.app.vault.getResourcePath(c.file);
		if (c.embed) await img.decode().then(() => stillFrom(c, img), () => undefined);
	},

	raster: async (c) => {
		const image = (await import("./three.ts")).decodeRaster(c.bytes, c.ext);
		const canvas = c.body.createEl("canvas", { cls: "unbox-image unbox-live" });
		canvas.width = image.width;
		canvas.height = image.height;
		canvas.getContext("2d")?.putImageData(image, 0, 0);
		still(c, canvas);
		note(c.body, `${image.width} × ${image.height} px`);
	},

	media: async (c) => {
		if (!c.detected && c.bytes.length && looksText(c.bytes)) return RENDERERS.auto(c);
		const audio = AUDIO.has(c.ext) || /audio/i.test(c.detected?.label ?? "");
		if (audio && c.bytes.length) {
			const wave = c.body.createDiv({ cls: "unbox-live" });
			try {
				await (await import("./wave.ts")).showWave({ ...c, body: wave }, c.bytes);
				const canvas = wave.querySelector("canvas");
				if (canvas) still(c, canvas, PLAYS_IN_OBSIDIAN);
				return;
			} catch { wave.remove(); }
		}
		const el = c.body.createEl(audio ? "audio" : "video", { cls: "unbox-media unbox-live" });
		if (c.embed && audio) c.body.createDiv({ cls: "unbox-note unbox-still", text: PLAYS_IN_OBSIDIAN });
		if (c.embed && el instanceof HTMLVideoElement) {
			el.addEventListener("loadeddata", () => {
				el.addEventListener("seeked", () => {
					stillFrom(c, el, PLAYS_IN_OBSIDIAN);
					el.currentTime = 0;
				}, { once: true });
				el.currentTime = Math.min(1, el.duration / 10 || 0);
			}, { once: true });
		}
		el.controls = true;
		el.preload = "metadata";
		fallbackOnError(c, el, c.detected?.label ?? `.${c.ext} files`);
		const wav = c.detected?.label === "AIFF audio" ? aiffToWav(c.bytes) : undefined;
		if (wav) note(c.body, "AIFF converted to WAV for playback.");
		el.src = wav ? objectUrl(c.owner, wav, "audio/wav") : c.bytes.length ? source(c) : c.app.vault.getResourcePath(c.file);
	},

	font: async (c) => {
		const family = `unbox-${Math.random().toString(36).slice(2)}`;
		const face = new FontFace(family, c.bytes.slice().buffer);
		await face.load();
		const fonts = c.body.doc.fonts;
		fonts.add(face);
		c.owner.register(() => fonts.delete(face));
		const box = c.body.createDiv({ cls: "unbox-font unbox-live" });
		box.style.setProperty("--unbox-family", `"${family}"`);
		const lines = [[48, "Aa Bb Cc"], [28, "The quick brown fox jumps over the lazy dog"], [18, "ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789 !?&@"], [14, "Sphinx of black quartz, judge my vow."]] as const;
		for (const [size, text] of lines) box.createDiv({ text, cls: `unbox-font-${size}` });
		if (c.embed) {
			const canvas = createEl("canvas");
			const g = canvas.getContext("2d");
			if (g) {
				const scale = 2;
				canvas.width = 900 * scale;
				canvas.height = lines.reduce((h, [size]) => h + size * 1.6, 0) * scale;
				g.scale(scale, scale);
				g.fillStyle = getComputedStyle(box).color;
				g.textBaseline = "top";
				let y = 0;
				for (const [size, text] of lines) {
					g.font = `${size}px "${family}"`;
					g.fillText(text, 0, y, 900);
					y += size * 1.6;
				}
				still(c, canvas);
			}
		}
	},

	model: async (c) => {
		if (looksText(c.bytes) && !canParseModel(c.ext)) return RENDERERS.auto(c);
		const stage = c.body.createDiv({ cls: "unbox-stage unbox-live" });
		const stats = (await import("./three.ts")).showModel(stage, c.bytes, canParseModel(c.ext) ? c.ext : "fbx", c.owner, (canvas) => still(c, canvas, "A still of the 3D model. Open the note in Obsidian to turn it."));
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
			const svg = c.body.createSvg("svg", { cls: "unbox-map", attr: { viewBox: `${minX - pad} ${minY - pad} ${maxX - minX + 2 * pad} ${maxY - minY + 2 * pad}`, preserveAspectRatio: "xMidYMid meet" } });
			for (const t of geo.tracks) svg.createSvg("polyline", { attr: { points: t.map(project).join(" "), "vector-effect": "non-scaling-stroke" } });
			for (const p of geo.points.slice(0, 5000)) {
				const [x, y] = project(p);
				svg.createSvg("circle", { attr: { cx: x, cy: y, r: pad / 8 } });
			}
			note(c.body, `${geo.tracks.length} tracks, ${geo.tracks.reduce((n, t) => n + t.length, 0).toLocaleString()} track points, ${geo.points.length.toLocaleString()} points`);
		} else note(c.body, "No coordinates found.");
		const src = c.body.createEl("details", { cls: "unbox-details" });
		src.createEl("summary", { text: "Source" });
		showText({ ...c, body: src }, text, "xml");
	},

	zip: async (c) => {
		const zip = listZip(c.bytes);
		const preview = previewEntry(zip.entries);
		if (preview) c.body.createEl("img", { cls: "unbox-image", attr: { src: objectUrl(c.owner, await readEntry(zip, preview), mimeOf(preview.name)) } });
		const content = await officeContent(zip).catch(() => undefined);
		if (content && "text" in content) {
			const doc = c.body.createDiv({ cls: "unbox-doc" });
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
		return c.ext === "pdf" && (!c.embed || c.edit) ? pdf.showPdfEditor(c) : pdf.showFirstPage(c);
	},

	cad: async (c) => {
		if (c.ext === "dxf" && looksText(c.bytes)) return (await import("./cad.ts")).showCad(c);
		note(c.body, c.ext === "dwg"
			? "DWG is AutoCAD's closed format, so unbox can't draw it. Save it as DXF (AutoCAD, LibreCAD and the free ODA File Converter can) to view and edit it here."
			: "This is a binary DXF. Save it as ASCII DXF to view and edit it here.");
		showBinary(c);
	},

	sheet: async (c) => (await import("./sheet.ts")).showSheet(c),

	word: async (c) => (c.embed && !c.edit ? RENDERERS.zip(c) : (await import("./docx.ts")).showDocx(c)),
};

function editable(kind: Kind, ext: string, bytes: Uint8Array): boolean {
	if (kind === "sheet") return WRITABLE_SHEETS.has(ext);
	if (kind === "pdf") return ext === "pdf";
	if (kind === "cad") return ext === "dxf" && looksText(bytes);
	if (kind === "word" || kind === "csv" || kind === "html") return true;
	if (kind === "auto") return looksText(bytes) && !(bytes[0] === 0xff && bytes[1] === 0xfe) && !(bytes[0] === 0xfe && bytes[1] === 0xff);
	return false;
}

function modeSwitch(el: HTMLElement, mode: Mode, pick: (m: Mode) => void): void {
	const group = createDiv({ cls: "unbox-modes", attr: { role: "group", "aria-label": "Mode" } });
	el.insertBefore(group, el.querySelector(".unbox-more"));
	for (const [m, icon, label] of [["preview", "eye", "Preview"], ["edit", "pencil", "Edit"]] as const) {
		const b = group.createEl("button", { cls: `unbox-mode${m === mode ? " is-active" : ""}`, attr: { type: "button", "aria-pressed": String(m === mode) } });
		setIcon(b.createSpan(), icon);
		b.createSpan({ text: label });
		b.addEventListener("click", () => { if (m !== mode) pick(m); });
	}
}

/** The viewer for a file, and how the header names it: what its content is, unless the extension's own editor can take it. */
function viewerChoice(file: TFile, ext: string, bytes: Uint8Array, detected: Detected | undefined): { kind: Kind; sections: string[]; readAs: boolean } {
	const own = kindOf(ext);
	if ((own === "model" && canParseModel(ext)) || own === "sheet" || own === "word" || own === "cad") return { kind: own, sections: sectionsOf(file.name), readAs: false };
	const found = detected?.kind ?? own;
	// .ts is both a video (MPEG transport stream, caught by sniff) and TypeScript: text is code
	if (found === "media" && !detected && looksText(bytes)) return { kind: "auto", sections: ["Developer Files"], readAs: false };
	// the content picked another viewer than the extension (a .txt that is a PNG): say so. Containers
	// (zip, tar, gz) are how many extensions are built, so they're not a surprise.
	return { kind: found, sections: sectionsOf(file.name), readAs: detected !== undefined && found !== own && found !== "zip" && found !== "archive" };
}

/** The mode a file opens in: the one last picked for it, else the default; a drawing's editor stays closed until Edit is picked. */
async function saveFile(app: App, file: TFile, data: string | Uint8Array): Promise<void> {
	if (typeof data === "string") await app.vault.modify(file, data);
	else await app.vault.modifyBinary(file, data.slice().buffer);
}

function openMode(path: string, kind: Kind): Mode {
	return modes.get(path) ?? (kind === "cad" ? "preview" : settings.defaultMode);
}

export async function render(app: App, file: TFile, el: HTMLElement, owner: Component, embed: boolean, redraw?: () => void): Promise<Ctx | undefined> {
	el.empty();
	const root = embed ? el.createDiv() : el;
	if (embed) el.addClass("unbox-embed");
	root.addClass("unbox", embed ? "is-embed" : "is-view");
	applyPalette(root);
	applyTheme(root);
	const head = root.createDiv({ cls: "unbox-head" });
	const body = root.createDiv({ cls: "unbox-body" });
	const ext = file.extension.toLowerCase();
	const big = file.stat.size > MAX_READ;
	const bytes = big ? new Uint8Array() : new Uint8Array(await app.vault.readBinary(file));
	const detected = sniff(bytes);
	const { kind, sections, readAs } = viewerChoice(file, ext, bytes, detected);
	const end = header(head, file, sections, detected, readAs);
	root.dataset.unboxKind = kind;
	if (big && !STREAMED.includes(kind)) {
		note(body, `The file is ${formatSize(file.stat.size)}. Files over ${formatSize(MAX_READ)} are not read, so only the format details are shown.`);
		return undefined;
	}
	const canEdit = (!embed || settings.editInEmbeds) && editable(kind, ext, bytes);
	const mode: Mode = canEdit ? openMode(file.path, kind) : "preview";
	const statusEl = createSpan({ cls: "unbox-status", attr: { "aria-live": "polite" } });
	end.prepend(statusEl);
	if (canEdit && redraw) modeSwitch(end, mode, (m) => { modes.set(file.path, m); redraw(); });
	const c: Ctx = {
		app, file, ext, bytes, body, owner, detected, embed,
		edit: mode === "edit",
		save: (data) => saveFile(app, file, data),
		statusEl,
		status: (state, text) => showStatus(statusEl, state, text),
	};
	const cached = embed ? stills.get(file.path) : undefined;
	if (cached?.mtime === file.stat.mtime) placeStill(c, cached);
	try {
		await RENDERERS[kind](c);
	} catch (e) {
		body.empty();
		note(body, `Could not open this as ${detected?.label ?? `.${ext}`}: ${e instanceof Error ? e.message : String(e)}`, true);
		showBinary(c);
	}
	return c;
}

export class Preview extends Component {
	private current?: Component;
	private ctx?: Ctx;
	constructor(private app: App, private file: TFile, private el: HTMLElement, private embed: boolean) { super(); }

	onload(): void {
		live.add(this);
		this.register(() => live.delete(this));
		// While focus is in the editor, a key scope of its own takes Cmd/Ctrl+S, B and I before
		// Obsidian's global hotkeys (Save, Toggle bold, Toggle italic) do. Tabs and embeds alike.
		const scope = new Scope(this.app.scope);
		for (const key of ["s", "b", "i"]) scope.register(["Mod"], key, () => {
			const run = key === "s" ? this.ctx?.saveNow : this.ctx?.keys?.[key];
			if (!run) return true;
			void run();
			return false;
		});
		let active = false;
		const leave = () => { if (active) this.app.keymap.popScope(scope); active = false; };
		this.registerDomEvent(this.el, "focusin", () => { if (!active) this.app.keymap.pushScope(scope); active = true; });
		this.registerDomEvent(this.el, "focusout", (e) => { if (!this.el.contains(e.relatedTarget as Node | null)) leave(); });
		this.register(leave);
		void this.draw();
	}

	/** Saves the editor's unsaved changes; false when this file has no editor open. */
	save(): boolean {
		if (!this.ctx?.saveNow) return false;
		void this.ctx.saveNow();
		return true;
	}

	/** Whether this preview holds the element, for the Save file command. */
	holds(el: Element | null): boolean {
		return el !== null && this.el.contains(el);
	}

	retheme(): void {
		const root = this.el.hasClass("unbox") ? this.el : this.el.querySelector<HTMLElement>(":scope > .unbox");
		if (root) applyTheme(root);
		this.ctx?.retheme?.();
	}

	async draw(): Promise<void> {
		this.ctx = undefined;
		if (this.current) this.removeChild(this.current);
		const inner = this.addChild(new Component());
		this.current = inner;
		const ctx = await render(this.app, this.file, this.el, inner, this.embed, () => void this.draw());
		if (this.current === inner) this.ctx = ctx;
	}
}
