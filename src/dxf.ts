/**
 * ASCII DXF kept as its own lines: read into records for drawing, and edited by replacing, adding or
 * removing only the pairs an edit touches, so the rest of the file is written back byte for byte.
 * Strings are "raw": one char per file byte (bytesToRaw), so any code page survives a save.
 */

export type Pair = [code: number, value: string];
export interface Rec { type: string; at: number; pairs: Pair[] }
export interface Ent extends Rec { subs: Rec[]; end: number; layer: string }
export type Hex = `#${string}`;
export interface Layer { name: string; color: number; rgb?: Hex; on: boolean }
export interface Block { name: string; base: [number, number]; ents: Ent[] }

export interface Dxf {
	lines: string[];
	eol: string;
	tail: boolean;
	version: string;
	utf8: boolean;
	layers: Map<string, Layer>;
	blocks: Map<string, Block>;
	ents: Ent[];
	/** Pair index of the ENTITIES section's ENDSEC, where new entities go; -1 when there is none. */
	entitiesEnd: number;
	header: Map<string, number>;
	owner?: string;
}

export function bytesToRaw(b: Uint8Array): string {
	let s = "";
	for (let i = 0; i < b.length; i += 0x8000) s += String.fromCodePoint(...b.subarray(i, i + 0x8000));
	return s;
}

export function rawToBytes(s: string): Uint8Array {
	const b = new Uint8Array(s.length);
	for (let i = 0; i < s.length; i++) b[i] = (s.codePointAt(i) ?? 0) & 0xff;
	return b;
}

export function isBinaryDxf(b: Uint8Array): boolean {
	return bytesToRaw(b.subarray(0, 18)) === "AutoCAD Binary DXF";
}

export function parseDxf(raw: string): Dxf {
	const eol = raw.includes("\r\n") ? "\r\n" : "\n";
	const lines = raw.split(/\r?\n/);
	const tail = lines.at(-1) === "";
	if (tail) lines.pop();
	return build(lines, eol, tail);
}

/** A header variable's value, e.g. "$INSUNITS". */
export function headerValue(d: Dxf, name: string): string | undefined {
	const at = d.header.get(name);
	return at === undefined ? undefined : d.lines[at * 2 + 1]?.trim();
}

export function withLines(d: Dxf, lines: string[]): Dxf {
	return build(lines, d.eol, d.tail);
}

export function dxfText(d: Dxf): string {
	return d.lines.join(d.eol) + (d.tail ? d.eol : "");
}

export const num = (r: Rec, code: number, fallback = 0): number => {
	const p = r.pairs.find((q) => q[0] === code);
	return p ? Number(p[1]) : fallback;
};
export const str = (r: Rec, code: number): string | undefined => r.pairs.find((q) => q[0] === code)?.[1].trim();
const nums = (r: Rec, code: number): number[] => r.pairs.filter((q) => q[0] === code).map((q) => Number(q[1]));

/** Records: each group code 0 starts one, and the pairs up to the next 0 belong to it. */
function records(lines: string[]): Rec[] {
	const recs: Rec[] = [];
	for (let p = 0; p * 2 + 1 < lines.length; p++) {
		const code = Number.parseInt(lines[p * 2], 10);
		if (Number.isNaN(code)) throw new Error(`line ${p * 2 + 1} is not a DXF group code`);
		const value = lines[p * 2 + 1];
		if (code === 0) recs.push({ type: value.trim(), at: p, pairs: [] });
		else recs.at(-1)?.pairs.push([code, value]);
	}
	if (!recs.some((r) => r.type === "SECTION")) throw new Error("no DXF sections found");
	return recs;
}

/** Records by the section they sit in; SECTION and ENDSEC themselves are in none. */
function sections(d: Dxf, recs: Rec[]): Map<string, Rec[]> {
	const out = new Map<string, Rec[]>();
	let section: Rec[] | undefined;
	let name = "";
	for (const r of recs) {
		if (r.type === "SECTION") {
			name = str(r, 2) ?? "";
			if (name === "HEADER") readHeader(d, r);
			section = out.get(name) ?? [];
			out.set(name, section);
		} else if (r.type === "ENDSEC") {
			if (name === "ENTITIES") d.entitiesEnd = r.at;
			section = undefined;
		} else section?.push(r);
	}
	return out;
}

function readBlocks(d: Dxf, recs: Rec[]): void {
	let block: Block | undefined;
	let inside: Rec[] = [];
	for (const r of recs) {
		if (r.type === "BLOCK") {
			block = { name: str(r, 2) ?? "", base: [num(r, 10), num(r, 20)], ents: [] };
			inside = [];
		} else if (r.type !== "ENDBLK") inside.push(r);
		else if (block) {
			block.ents = group(inside);
			d.blocks.set(block.name, block);
			block = undefined;
		}
	}
}

function build(lines: string[], eol: string, tail: boolean): Dxf {
	const d: Dxf = { lines, eol, tail, version: "", utf8: false, layers: new Map(), blocks: new Map(), ents: [], entitiesEnd: -1, header: new Map() };
	const bySection = sections(d, records(lines));
	for (const r of bySection.get("TABLES") ?? []) readTable(d, r);
	readBlocks(d, bySection.get("BLOCKS") ?? []);
	d.ents = group(bySection.get("ENTITIES") ?? []);
	d.utf8 = d.version >= "AC1021" || validUtf8(lines);
	return d;
}

function readHeader(d: Dxf, r: Rec): void {
	for (let k = 0; k < r.pairs.length - 1; k++) {
		if (r.pairs[k][0] === 9) d.header.set(r.pairs[k][1].trim(), r.at + 2 + k);
	}
	const v = d.header.get("$ACADVER");
	if (v !== undefined) d.version = d.lines[v * 2 + 1].trim();
}

function readTable(d: Dxf, r: Rec): void {
	if (r.type === "LAYER") {
		const name = str(r, 2) ?? "0";
		const color = num(r, 62, 7);
		const rgb = r.pairs.find((q) => q[0] === 420);
		d.layers.set(name, { name, color: Math.abs(color) || 7, rgb: rgb ? hexOf(Number(rgb[1])) : undefined, on: color >= 0 && !(num(r, 70) & 1) });
	} else if (r.type === "BLOCK_RECORD" && str(r, 2)?.toUpperCase() === "*MODEL_SPACE") d.owner = str(r, 5);
}

function validUtf8(lines: string[]): boolean {
	const raw = lines.join("\n");
	if (!/[\u0080-\u00ff]/.test(raw)) return false;
	try { new TextDecoder("utf-8", { fatal: true }).decode(rawToBytes(raw)); return true; } catch { return false; }
}

/** Entities with the records that belong to them: a POLYLINE's VERTEXes, an INSERT's ATTRIBs, up to SEQEND. */
function group(recs: Rec[]): Ent[] {
	const out: Ent[] = [];
	let open: Ent | undefined;
	for (const r of recs) {
		if (open && (r.type === "VERTEX" || r.type === "ATTRIB" || r.type === "SEQEND")) {
			open.subs.push(r);
			open.end = r.at + 1 + r.pairs.length;
			if (r.type === "SEQEND") open = undefined;
			continue;
		}
		const e: Ent = { ...r, subs: [], end: r.at + 1 + r.pairs.length, layer: str(r, 8) ?? "0" };
		out.push(e);
		open = r.type === "POLYLINE" || (r.type === "INSERT" && num(r, 66) === 1) ? e : undefined;
	}
	return out;
}

// ---------- colors ----------

const hexOf = (n: number): Hex => `#${(n & 0xffffff).toString(16).padStart(6, "0")}`;
const ACI_FIXED: Hex[] = ["#000000", "#ff0000", "#ffff00", "#00ff00", "#00ffff", "#0000ff", "#ff00ff", "#ffffff", "#808080", "#c0c0c0"];
const ACI_GRAYS: Hex[] = ["#333333", "#505050", "#696969", "#828282", "#bebebe", "#ffffff"];

/** AutoCAD Color Index to hex: 1-9 fixed, 10-249 by hue in 24 steps of 15° with five shades, 250-255 grays. */
export function aciHex(i: number): Hex {
	if (i < 10) return ACI_FIXED[Math.max(0, i)];
	if (i >= 250) return ACI_GRAYS[Math.min(i, 255) - 250];
	const hue = (Math.floor(i / 10) - 1) * 15;
	const shade = i % 10;
	const v = [1, 1, 0.8, 0.8, 0.6, 0.6, 0.5, 0.5, 0.3, 0.3][shade];
	const s = shade % 2 ? 0.5 : 1;
	const f = (n: number) => {
		const k = (n + hue / 60) % 6;
		return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))));
	};
	return `#${[f(5), f(3), f(1)].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
}

export function nearestAci(hex: string): number {
	const rgb = (h: string) => [1, 3, 5].map((k) => Number.parseInt(h.slice(k, k + 2), 16));
	const [r, g, b] = rgb(hex);
	let best = 7;
	let bestD = Infinity;
	for (let i = 1; i < 256; i++) {
		if (i === 7) continue;
		const [r2, g2, b2] = rgb(aciHex(i));
		const dist = (r - r2) ** 2 + (g - g2) ** 2 + (b - b2) ** 2;
		if (dist < bestD) { bestD = dist; best = i; }
	}
	return best;
}

/**
 * A drawing color readable on the page: on a dark theme very dark colors (pure blue) mix toward
 * white, on a light theme very light ones (yellow) toward black. The hue stays.
 */
export function legible(hex: Hex, dark: boolean): Hex {
	const ch = [1, 3, 5].map((k) => Number.parseInt(hex.slice(k, k + 2), 16));
	const lum = ch.map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
	const y = 0.2126 * lum[0] + 0.7152 * lum[1] + 0.0722 * lum[2];
	const [to, by] = dark ? [255, y < 0.12 ? 0.45 : 0] : [0, y > 0.6 ? 0.35 : 0];
	if (!by) return hex;
	return `#${ch.map((v) => Math.round(v + (to - v) * by).toString(16).padStart(2, "0")).join("")}`;
}

/** "fg" is color 7: black on light, white on dark. "block" takes the color of the INSERT that draws it. */
export type Color = Hex | "fg" | "block";

export function colorOf(d: Dxf, r: Rec, layer: string, inBlock: boolean): Color {
	const rgb = r.pairs.find((q) => q[0] === 420);
	if (rgb) return hexOf(Number(rgb[1]));
	const aci = num(r, 62, 256);
	if (aci === 0 || (inBlock && layer === "0" && aci === 256)) return "block";
	if (aci === 256) {
		const l = d.layers.get(layer);
		if (l?.rgb) return l.rgb;
		return l && l.color !== 7 ? aciHex(l.color) : "fg";
	}
	return Math.abs(aci) === 7 ? "fg" : aciHex(Math.abs(aci));
}

// ---------- geometry ----------

export type Shape =
	| { kind: "path"; d: string; fill?: "solid" | "pattern"; point?: boolean; mirror?: boolean }
	| { kind: "text"; text: string; x: number; y: number; h: number; rot: number; anchor: "start" | "middle" | "end"; base: "top" | "middle" | "bottom" | "baseline"; mirror?: boolean }
	| { kind: "block"; name: string; x: number; y: number; rot: number; sx: number; sy: number; mirror?: boolean };

const f = (n: number) => +n.toFixed(6);
const xy = (x: number, y: number) => `${f(x)} ${f(y)}`;
const OCS = new Set(["CIRCLE", "ARC", "LWPOLYLINE", "POLYLINE", "TEXT", "ATTRIB", "INSERT", "HATCH", "SOLID", "TRACE"]);
/** An entity drawn with its Z axis pointing down (a mirrored copy): its own X runs the other way. */
const mirrored = (r: Rec) => OCS.has(r.type) && num(r, 230, 1) < 0;

interface Vertex { x: number; y: number; b: number }

export function polyPath(pts: Vertex[], closed: boolean): string {
	if (!pts.length) return "";
	let d = `M${xy(pts[0].x, pts[0].y)}`;
	const n = pts.length;
	for (let i = 0; i < n - 1; i++) d += segment(pts[i], pts[i + 1], pts[i].b);
	if (closed && pts[n - 1].b) d += segment(pts[n - 1], pts[0], pts[n - 1].b);
	return closed ? `${d}Z` : d;
}

/** A polyline segment; a bulge is tan(angle / 4) of the arc that replaces the straight line, positive counterclockwise. */
function segment(a: Vertex, b: Vertex, bulge: number): string {
	if (!bulge) return `L${xy(b.x, b.y)}`;
	const theta = 4 * Math.atan(Math.abs(bulge));
	const r = Math.hypot(b.x - a.x, b.y - a.y) / (2 * Math.sin(theta / 2));
	return `A${f(r)} ${f(r)} 0 ${theta > Math.PI ? 1 : 0} ${bulge > 0 ? 1 : 0} ${xy(b.x, b.y)}`;
}

export function circlePath(cx: number, cy: number, r: number): string {
	return `M${xy(cx + r, cy)}A${f(r)} ${f(r)} 0 1 1 ${xy(cx - r, cy)}A${f(r)} ${f(r)} 0 1 1 ${xy(cx + r, cy)}Z`;
}

export function arcPath(cx: number, cy: number, r: number, a0: number, a1: number): string {
	const sweep = (((a1 - a0) % 360) + 360) % 360 || 360;
	if (sweep >= 359.9999) return circlePath(cx, cy, r);
	const at = (a: number) => xy(cx + r * Math.cos((a * Math.PI) / 180), cy + r * Math.sin((a * Math.PI) / 180));
	return `M${at(a0)}A${f(r)} ${f(r)} 0 ${sweep > 180 ? 1 : 0} 1 ${at(a1)}`;
}

function ellipsePath(cx: number, cy: number, mx: number, my: number, ratio: number, t0: number, t1: number): string {
	const a = Math.hypot(mx, my);
	const rot = f((Math.atan2(my, mx) * 180) / Math.PI);
	const at = (t: number) => xy(cx + mx * Math.cos(t) - my * ratio * Math.sin(t), cy + my * Math.cos(t) + mx * ratio * Math.sin(t));
	const span = (((t1 - t0) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) || 2 * Math.PI;
	const arc = (to: number, large: number) => `A${f(a)} ${f(a * ratio)} ${rot} ${large} 1 ${at(to)}`;
	if (span >= 2 * Math.PI - 1e-9) return `M${at(t0)}${arc(t0 + Math.PI, 0)}${arc(t0, 0)}Z`;
	return `M${at(t0)}${arc(t1, span > Math.PI ? 1 : 0)}`;
}

/** A point on a (rational) B-spline by de Boor's algorithm. */
function deBoor(t: number, p: number, knots: number[], ctrl: [number, number][], w: number[]): [number, number] {
	const n = ctrl.length;
	let k = p;
	while (k < n - 1 && t >= knots[k + 1]) k++;
	const d = [];
	for (let j = 0; j <= p; j++) {
		const i = Math.min(Math.max(j + k - p, 0), n - 1);
		const wi = w[i] ?? 1;
		d.push([ctrl[i][0] * wi, ctrl[i][1] * wi, wi]);
	}
	for (let r = 1; r <= p; r++) {
		for (let j = p; j >= r; j--) {
			const lo = knots[j + k - p] ?? 0;
			const span = (knots[j + 1 + k - r] ?? lo) - lo;
			const alpha = span ? (t - lo) / span : 0;
			for (let c = 0; c < 3; c++) d[j][c] = (1 - alpha) * d[j - 1][c] + alpha * d[j][c];
		}
	}
	return [d[p][0] / d[p][2], d[p][1] / d[p][2]];
}

export function splinePoints(degree: number, knots: number[], ctrl: [number, number][], weights: number[]): [number, number][] {
	if (ctrl.length < 2 || knots.length < ctrl.length + degree + 1) return ctrl;
	const t0 = knots[degree];
	const t1 = knots[ctrl.length];
	const steps = Math.min(Math.max(ctrl.length * 12, 32), 2000);
	const out: [number, number][] = [];
	for (let s = 0; s <= steps; s++) out.push(deBoor(t0 + ((t1 - t0) * s) / steps, degree, knots, ctrl, weights));
	return out;
}

const pairsXY = (r: Rec, xCode: number): [number, number][] => {
	const out: [number, number][] = [];
	for (const [code, v] of r.pairs) {
		const last = out.at(-1);
		if (code === xCode) out.push([Number(v), 0]);
		else if (code === xCode + 10 && last) last[1] = Number(v);
	}
	return out;
};
const line = (pts: [number, number][], closed = false) => polyPath(pts.map(([x, y]) => ({ x, y, b: 0 })), closed);

/** A smooth curve through fit points (Catmull-Rom as cubic Béziers), for splines saved with fit points only. */
export function smoothPath(pts: [number, number][], closed: boolean): string {
	if (pts.length < 3) return line(pts, closed);
	const n = pts.length;
	const at = (i: number) => pts[closed ? (i + n) % n : Math.min(Math.max(i, 0), n - 1)];
	let d = `M${xy(...pts[0])}`;
	for (let i = 0; i < (closed ? n : n - 1); i++) {
		const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
		d += `C${xy(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)} ${xy(p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)} ${xy(...p2)}`;
	}
	return closed ? `${d}Z` : d;
}

/** MTEXT and TEXT strings as plain text: \U+ escapes, %% codes, and MTEXT's inline formatting removed. */
export function plainText(s: string, mtext: boolean): string {
	let t = s.replace(/\\U\+([0-9a-f]{4})/gi, (_, h: string) => String.fromCodePoint(Number.parseInt(h, 16)))
		.replace(/%%[dD]/g, "°").replace(/%%[pP]/g, "±").replace(/%%[cC]/g, "⌀").replace(/%%[uUoOkK]/g, "").replaceAll("%%%", "%");
	if (!mtext) return t;
	t = t.replaceAll(String.raw`\\`, "\uE002").replaceAll(String.raw`\{`, "\uE000").replaceAll(String.raw`\}`, "\uE001")
		.replace(/\\[Pp]/g, "\n").replaceAll(String.raw`\~`, " ")
		.replace(/\\S([^;^#/]*)[\^#/]([^;]*);/g, "$1/$2")
		.replace(/\\[fFcCHhTtQqWwAap][^;]*;/g, "")
		.replace(/\\[LlOoKkNX]/g, "")
		.replace(/[{}]/g, "");
	return t.replaceAll("\uE000", "{").replaceAll("\uE001", "}").replaceAll("\uE002", "\\");
}

export function displayText(d: Dxf, raw: string): string {
	return d.utf8 ? new TextDecoder().decode(rawToBytes(raw)) : raw;
}

const H_ANCHOR = ["start", "middle", "end", "start", "middle", "start"] as const;
const V_BASE = ["baseline", "bottom", "middle", "top"] as const;

function textShape(d: Dxf, r: Rec, vCode: number): Shape | undefined {
	const raw = r.pairs.find((q) => q[0] === 1)?.[1];
	if (raw === undefined || (r.type === "ATTRIB" && num(r, 70) & 1)) return undefined;
	const h72 = num(r, 72);
	const v = num(r, vCode);
	const aligned = h72 !== 0 || v !== 0;
	return {
		kind: "text", text: plainText(displayText(d, raw), false),
		x: aligned && r.pairs.some((q) => q[0] === 11) ? num(r, 11) : num(r, 10),
		y: aligned && r.pairs.some((q) => q[0] === 21) ? num(r, 21) : num(r, 20),
		h: num(r, 40, 1), rot: num(r, 50), anchor: H_ANCHOR[h72] ?? "start", base: h72 === 4 ? "middle" : (V_BASE[v] ?? "baseline"),
		mirror: mirrored(r),
	};
}

function mtextShape(d: Dxf, r: Rec): Shape {
	const raw = r.pairs.filter((q) => q[0] === 3).map((q) => q[1]).join("") + (r.pairs.find((q) => q[0] === 1)?.[1] ?? "");
	const at = num(r, 71, 1) - 1;
	const rot = r.pairs.some((q) => q[0] === 11) ? (Math.atan2(num(r, 21), num(r, 11)) * 180) / Math.PI : (num(r, 50) * 180) / Math.PI;
	return {
		kind: "text", text: plainText(displayText(d, raw), true), x: num(r, 10), y: num(r, 20), h: num(r, 40, 1), rot,
		anchor: (["start", "middle", "end"] as const)[at % 3] ?? "start", base: (["top", "middle", "bottom"] as const)[Math.floor(at / 3)] ?? "top",
	};
}

/** Reads a HATCH's boundary pairs in order: each read moves past the next pair with that code. */
class PairReader {
	private readonly r: Rec;
	private i: number;
	constructor(r: Rec, from: number) {
		this.r = r;
		this.i = from;
	}
	next(code: number): number {
		const { pairs } = this.r;
		while (this.i < pairs.length && pairs[this.i][0] !== code) this.i++;
		return this.i < pairs.length ? Number(pairs[this.i++][1]) : 0;
	}
}

type Arc = { cx: number; cy: number; rx: number; ry: number; rot: number; a0: number; a1: number; ccw: boolean };

/** Points along an elliptical arc; a clockwise edge's angles run the other way. */
function sampleArc(a: Arc): [number, number][] {
	const [a0, a1] = a.ccw ? [a.a0, a.a1] : [-a.a0, -a.a1];
	const dir = a.ccw ? 1 : -1;
	const span = ((((a1 - a0) * dir) % 360) + 360) % 360 || 360;
	const c = Math.cos(a.rot), s = Math.sin(a.rot);
	return Array.from({ length: 33 }, (_, k): [number, number] => {
		const t = ((a0 + (dir * span * k) / 32) * Math.PI) / 180;
		const ex = a.rx * Math.cos(t), ey = a.ry * Math.sin(t);
		return [a.cx + ex * c - ey * s, a.cy + ex * s + ey * c];
	});
}

function hatchSpline(rd: PairReader): [number, number][] {
	const degree = rd.next(94);
	const rational = rd.next(73);
	rd.next(74);
	const [nk, nc] = [rd.next(95), rd.next(96)];
	const knots = Array.from({ length: nk }, () => rd.next(40));
	const ctrl: [number, number][] = [];
	const w: number[] = [];
	for (let k = 0; k < nc; k++) {
		ctrl.push([rd.next(10), rd.next(20)]);
		if (rational) w.push(rd.next(42));
	}
	return splinePoints(degree, knots, ctrl, w);
}

/** One edge of an edge-defined boundary loop: 1 line, 2 circular arc, 3 elliptical arc, 4 spline. */
function hatchEdge(rd: PairReader): [number, number][] {
	const type = rd.next(72);
	if (type === 1) return [[rd.next(10), rd.next(20)], [rd.next(11), rd.next(21)]];
	if (type === 2) {
		const [cx, cy, r, a0, a1, ccw] = [rd.next(10), rd.next(20), rd.next(40), rd.next(50), rd.next(51), rd.next(73)];
		return sampleArc({ cx, cy, rx: r, ry: r, rot: 0, a0, a1, ccw: ccw !== 0 });
	}
	if (type === 3) {
		const [cx, cy, mx, my, ratio, a0, a1, ccw] = [rd.next(10), rd.next(20), rd.next(11), rd.next(21), rd.next(40), rd.next(50), rd.next(51), rd.next(73)];
		const a = Math.hypot(mx, my);
		return sampleArc({ cx, cy, rx: a, ry: a * ratio, rot: Math.atan2(my, mx), a0, a1, ccw: ccw !== 0 });
	}
	return type === 4 ? hatchSpline(rd) : [];
}

function hatchLoop(rd: PairReader): string {
	if (rd.next(92) & 2) {
		const bulges = rd.next(72);
		const closed = rd.next(73);
		const n = rd.next(93);
		const pts = Array.from({ length: n }, (): Vertex => ({ x: rd.next(10), y: rd.next(20), b: bulges ? rd.next(42) : 0 }));
		return polyPath(pts, closed !== 0 || n > 2);
	}
	const edges = rd.next(93);
	const pts = Array.from({ length: edges }, () => hatchEdge(rd)).flat();
	return pts.length ? line(pts, true) : "";
}

function hatchPath(r: Rec): string {
	const from = r.pairs.findIndex((q) => q[0] === 91);
	if (from < 0) return "";
	const rd = new PairReader(r, from);
	const loops = rd.next(91);
	return Array.from({ length: loops }, () => hatchLoop(rd)).join("");
}

type PathShape = Extract<Shape, { kind: "path" }>;
const pathOf = (e: Ent, d: string, extra: Partial<PathShape> = {}): Shape[] => (d ? [{ kind: "path", d, mirror: mirrored(e), ...extra }] : []);
const at = (e: Ent, x: number): [number, number] => [num(e, x), num(e, x + 10)];
/** A SOLID's fourth corner: missing means a triangle, so it repeats the third. */
const fourth = (e: Ent): [number, number] => [num(e, 13, num(e, 12)), num(e, 23, num(e, 22))];

function lwPoints(e: Ent): Vertex[] {
	const pts: Vertex[] = [];
	for (const [code, v] of e.pairs) {
		const last = pts.at(-1);
		if (code === 10) pts.push({ x: Number(v), y: 0, b: 0 });
		else if (code === 20 && last) last.y = Number(v);
		else if (code === 42 && last) last.b = Number(v);
	}
	return pts;
}

function polylineShapes(e: Ent): Shape[] | undefined {
	if (num(e, 70) & (16 | 64)) return undefined;
	const pts = e.subs.filter((s) => s.type === "VERTEX" && !(num(s, 70) & 16)).map((s) => ({ x: num(s, 10), y: num(s, 20), b: num(s, 42) }));
	return pathOf(e, polyPath(pts, (num(e, 70) & 1) === 1));
}

function splineShapes(e: Ent): Shape[] {
	const ctrl = pairsXY(e, 10);
	const closed = (num(e, 70) & 1) === 1;
	return pathOf(e, ctrl.length ? line(splinePoints(num(e, 71, 3), nums(e, 40), ctrl, nums(e, 41)), closed) : smoothPath(pairsXY(e, 11), closed));
}

const solidShapes = (e: Ent): Shape[] => pathOf(e, line([at(e, 10), at(e, 11), fourth(e), at(e, 12)], true), { fill: "solid" });

/** An INSERT draws its block once per cell of its grid (capped at 400), then its visible ATTRIBs. */
function insertShapes(d: Dxf, e: Ent): Shape[] {
	const name = str(e, 2) ?? "";
	const [cols, rows] = [Math.max(1, num(e, 70, 1)), Math.max(1, num(e, 71, 1))];
	const rot = num(e, 50);
	const [cs, rs] = [num(e, 44), num(e, 45)];
	const c = Math.cos((rot * Math.PI) / 180), s = Math.sin((rot * Math.PI) / 180);
	const cells = Array.from({ length: Math.min(cols * rows, 400) }, (_, i): Shape => {
		const [ox, oy] = [(i % cols) * cs, Math.floor(i / cols) * rs];
		return { kind: "block", name, x: num(e, 10) + ox * c - oy * s, y: num(e, 20) + ox * s + oy * c, rot, sx: num(e, 41, 1), sy: num(e, 42, 1), mirror: mirrored(e) };
	});
	const attribs = e.subs.filter((a) => a.type === "ATTRIB").map((a) => textShape(d, a, 74)).filter((t): t is Shape => t !== undefined);
	return [...cells, ...attribs];
}

/** XLINE and RAY are endless and stay out; types missing here aren't drawn either. */
const DRAWERS = new Map<string, (d: Dxf, e: Ent) => Shape[] | undefined>(Object.entries({
	LINE: (_, e) => pathOf(e, line([at(e, 10), at(e, 11)])),
	POINT: (_, e) => pathOf(e, `M${xy(...at(e, 10))}h0`, { point: true }),
	CIRCLE: (_, e) => pathOf(e, circlePath(num(e, 10), num(e, 20), num(e, 40))),
	ARC: (_, e) => pathOf(e, arcPath(num(e, 10), num(e, 20), num(e, 40), num(e, 50), num(e, 51))),
	ELLIPSE: (_, e) => pathOf(e, ellipsePath(num(e, 10), num(e, 20), num(e, 11), num(e, 21), num(e, 40, 1), num(e, 41), num(e, 42, 2 * Math.PI))),
	LWPOLYLINE: (_, e) => pathOf(e, polyPath(lwPoints(e), (num(e, 70) & 1) === 1)),
	POLYLINE: (_, e) => polylineShapes(e),
	LEADER: (_, e) => pathOf(e, line(pairsXY(e, 10))),
	SPLINE: (_, e) => splineShapes(e),
	SOLID: (_, e) => solidShapes(e),
	TRACE: (_, e) => solidShapes(e),
	"3DFACE": (_, e) => pathOf(e, line([at(e, 10), at(e, 11), at(e, 12), at(e, 13)], true)),
	HATCH: (_, e) => pathOf(e, hatchPath(e), { fill: num(e, 70) === 1 ? "solid" : "pattern" }),
	TEXT: (d, e) => [textShape(d, e, 73)].filter((t): t is Shape => t !== undefined),
	MTEXT: (d, e) => [mtextShape(d, e)],
	INSERT: insertShapes,
	DIMENSION: (_, e) => {
		const name = str(e, 2);
		return name ? [{ kind: "block", name, x: 0, y: 0, rot: 0, sx: 1, sy: 1 }] : [];
	},
} satisfies Record<string, (d: Dxf, e: Ent) => Shape[] | undefined>));

/** What an entity draws, in drawing units; INSERT and DIMENSION draw a block. Undefined: not drawn here. */
export function shapesOf(d: Dxf, e: Ent): Shape[] | undefined {
	return DRAWERS.get(e.type)?.(d, e);
}

/** Paper-space entities belong to a layout sheet, not the drawing. */
export const inModel = (e: Ent): boolean => num(e, 67) !== 1;

// ---------- edits: each returns a new Dxf built from new lines ----------

const fmt = (n: number) => String(Math.round(n * 1e9) / 1e9 || 0);
const codeLine = (code: number) => String(code).padStart(3);

/** The point codes an edit moves: absolute X codes (Y is X + 10). Direction vectors (ELLIPSE 11, MTEXT 11) stay. */
const MOVE: Record<string, number[]> = {
	LINE: [10, 11], LWPOLYLINE: [10], VERTEX: [10], CIRCLE: [10], ARC: [10], ELLIPSE: [10], SPLINE: [10, 11],
	TEXT: [10, 11], ATTRIB: [10, 11], MTEXT: [10], POINT: [10], INSERT: [10], SOLID: [10, 11, 12, 13],
	TRACE: [10, 11, 12, 13], "3DFACE": [10, 11, 12, 13], HATCH: [10], LEADER: [10], POLYLINE: [],
};
export const movable = (e: Ent): boolean => e.type in MOVE;

export function moveEnt(d: Dxf, i: number, dx: number, dy: number): Dxf {
	const e = d.ents[i];
	const lines = [...d.lines];
	const flip = mirrored(e) ? -1 : 1;
	for (const r of [e, ...e.subs]) {
		const codes = MOVE[r.type] ?? [];
		const from = r.type === "HATCH" ? r.pairs.findIndex((q) => q[0] === 91) : 0;
		r.pairs.forEach(([code, v], k) => {
			if (k < from) return;
			let delta: number | undefined;
			if (codes.includes(code)) delta = dx * flip;
			else if (codes.includes(code - 10)) delta = dy;
			if (delta !== undefined) lines[(r.at + 1 + k) * 2 + 1] = fmt(Number(v) + delta);
		});
	}
	return withLines(d, lines);
}

export function removeEnt(d: Dxf, i: number): Dxf {
	const e = d.ents[i];
	const lines = [...d.lines];
	lines.splice(e.at * 2, (e.end - e.at) * 2);
	return withLines(d, lines);
}

/** Sets a code's value in an entity's main record (and its sub-records with `subs`), adding it after the layer when missing. */
function setCode(d: Dxf, i: number, code: number, value: string | undefined, subs = false): Dxf {
	const e = d.ents[i];
	const lines = [...d.lines];
	const recs = subs ? [e, ...e.subs] : [e];
	for (const r of [...recs].reverse()) {
		const k = r.pairs.findIndex((q) => q[0] === code);
		if (k >= 0) {
			if (value === undefined) lines.splice((r.at + 1 + k) * 2, 2);
			else lines[(r.at + 1 + k) * 2 + 1] = value;
		} else if (value !== undefined) {
			const after = r.pairs.findIndex((q) => q[0] === 8);
			const at = (r.at + 1 + (after >= 0 ? after + 1 : 0)) * 2;
			lines.splice(at, 0, codeLine(code), value);
		}
	}
	return withLines(d, lines);
}

/** Color by ACI number; undefined means ByLayer. A true color (420) would override it, so it goes. */
export function setColor(d: Dxf, i: number, aci: number | undefined): Dxf {
	const plain = d.ents[i].pairs.some((q) => q[0] === 420) ? setCode(d, i, 420, undefined) : d;
	return setCode(plain, i, 62, aci === undefined ? undefined : String(aci));
}

export function setLayer(d: Dxf, i: number, layer: string): Dxf {
	return setCode(d, i, 8, layer, true);
}

/** Non-ASCII as \U+XXXX, which every DXF version reads in any code page; MTEXT also escapes its own syntax. */
export function encodeText(s: string, mtext: boolean): string {
	const t = mtext ? s.replaceAll("\\", String.raw`\\`).replace(/[{}]/g, (c) => `\\${c}`).replace(/\r?\n/g, String.raw`\P`) : s.replace(/\r?\n/g, " ");
	return t.replace(/[^\x20-\x7e]/g, (c) => String.raw`\U+${(c.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")}`);
}

export function setText(d: Dxf, i: number, text: string): Dxf {
	const e = d.ents[i];
	if (e.type !== "MTEXT") return setCode(d, i, 1, encodeText(text, false));
	const lines = [...d.lines];
	const enc = encodeText(text, true);
	const chunks = enc.match(/[\s\S]{1,250}/g) ?? [""];
	const last = chunks.pop() ?? "";
	const kept: string[] = [];
	e.pairs.forEach(([code, v], k) => {
		if (code === 3) return;
		const codeText = lines[(e.at + 1 + k) * 2];
		if (code === 1) kept.push(...chunks.flatMap((c) => [codeLine(3), c]), codeText, last);
		else kept.push(codeText, v);
	});
	lines.splice((e.at + 1) * 2, e.pairs.length * 2, ...kept);
	return withLines(d, lines);
}

export type NewEnt =
	| { type: "line"; a: [number, number]; b: [number, number] }
	| { type: "rect"; a: [number, number]; b: [number, number] }
	| { type: "circle"; c: [number, number]; r: number }
	| { type: "text"; at: [number, number]; h: number; text: string };

export const isR12 = (d: Dxf): boolean => !d.version || d.version <= "AC1009";

function nextHandle(d: Dxf): () => string {
	let max = 0n;
	const seedAt = d.header.get("$HANDSEED");
	d.lines.forEach((l, k) => {
		if (k % 2 === 0 && k !== (seedAt ?? -1) * 2 && (l.trim() === "5" || l.trim() === "105")) {
			try { const h = BigInt(`0x${d.lines[k + 1].trim()}`); if (h > max) max = h; } catch { /* not a handle */ }
		}
	});
	if (seedAt !== undefined) {
		try { const s = BigInt(`0x${d.lines[seedAt * 2 + 1].trim()}`) - 1n; if (s > max) max = s; } catch { /* keep max */ }
	}
	return () => (++max).toString(16).toUpperCase();
}

type Out = [number, string | number][];
const point = (code: number, [x, y]: [number, number]): Out => [[code, x], [code + 10, y], [code + 20, 0]];

/** A rectangle: an LWPOLYLINE, or on R12 (which has none) a POLYLINE with its VERTEXes and SEQEND. */
function rectRecord(a: [number, number], b: [number, number], r12: boolean, layer: string): [string, string, Out] {
	const corners: [number, number][] = [a, [b[0], a[1]], b, [a[0], b[1]]];
	if (!r12) return ["LWPOLYLINE", "AcDbPolyline", [[90, "4"], [70, "1"], ...corners.flatMap(([x, y]): Out => [[10, x], [20, y]])]];
	const vertices = corners.flatMap((c): Out => [[0, "VERTEX"], [8, layer], ...point(10, c)]);
	return ["POLYLINE", "", [[66, "1"], ...point(10, [0, 0]), [70, "1"], ...vertices, [0, "SEQEND"], [8, layer]]];
}

/** The new entity's type, subclass marker and the pairs after its common head. */
function newRecord(n: NewEnt, r12: boolean, layer: string): [string, string, Out] {
	if (n.type === "line") return ["LINE", "AcDbLine", [...point(10, n.a), ...point(11, n.b)]];
	if (n.type === "circle") return ["CIRCLE", "AcDbCircle", [...point(10, n.c), [40, n.r]]];
	if (n.type === "rect") return rectRecord(n.a, n.b, r12, layer);
	const tail: Out = r12 ? [] : [[100, "AcDbText"]];
	return ["TEXT", "AcDbText", [...point(10, n.at), [40, n.h], [1, encodeText(n.text, false)], ...tail]];
}

/** A new model-space entity at the end of ENTITIES, written the way the file's own version expects. */
export function addEnt(d: Dxf, n: NewEnt, layer: string, aci?: number): Dxf {
	if (d.entitiesEnd < 0) throw new Error("this file has no ENTITIES section");
	const r12 = isR12(d);
	const handle = nextHandle(d);
	const [type, sub, body] = newRecord(n, r12, layer);
	const head: Out = [[0, type]];
	if (!r12) head.push([5, handle()], [330, d.owner ?? "1F"], [100, "AcDbEntity"]);
	head.push([8, layer]);
	if (aci !== undefined) head.push([62, String(aci)]);
	if (!r12 && sub) head.push([100, sub]);
	const out = [...head, ...body].flatMap(([code, v]) => [codeLine(code), typeof v === "number" ? fmt(v) : v]);
	const lines = [...d.lines];
	lines.splice(d.entitiesEnd * 2, 0, ...out);
	const seedAt = d.header.get("$HANDSEED");
	if (!r12 && seedAt !== undefined) lines[seedAt * 2 + 1] = handle();
	return withLines(d, lines);
}
