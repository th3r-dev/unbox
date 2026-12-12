export interface Entry { name: string; size: number; packed?: number; method?: number; offset?: number }

const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

export interface Zip { entries: Entry[]; base: number; bytes: Uint8Array }

export function listZip(b: Uint8Array): Zip {
	let eocd = -1;
	for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) {
		if (u32(b, i) === 0x06054b50) { eocd = i; break; }
	}
	if (eocd < 0) throw new Error("No ZIP central directory found");
	const count = u16(b, eocd + 10);
	const cdSize = u32(b, eocd + 12);
	const cdOffset = u32(b, eocd + 16);
	const base = eocd - cdSize - cdOffset;
	const utf8 = new TextDecoder();
	const entries: Entry[] = [];
	let p = base + cdOffset;
	for (let n = 0; n < count && u32(b, p) === 0x02014b50; n++) {
		const nameLen = u16(b, p + 28);
		entries.push({
			name: utf8.decode(b.subarray(p + 46, p + 46 + nameLen)),
			method: u16(b, p + 10),
			packed: u32(b, p + 20),
			size: u32(b, p + 24),
			offset: u32(b, p + 42),
		});
		p += 46 + nameLen + u16(b, p + 30) + u16(b, p + 32);
	}
	return { entries, base, bytes: b };
}

async function inflate(data: Uint8Array, format: "deflate-raw" | "gzip"): Promise<Uint8Array> {
	const stream = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream(format));
	return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function readEntry(zip: Zip, e: Entry): Promise<Uint8Array> {
	const b = zip.bytes;
	const h = zip.base + (e.offset ?? 0);
	if (u32(b, h) !== 0x04034b50) throw new Error(`Bad local header for ${e.name}`);
	const start = h + 30 + u16(b, h + 26) + u16(b, h + 28);
	const data = b.subarray(start, start + (e.packed ?? 0));
	if (e.method === 0) return data;
	if (e.method === 8) return inflate(data, "deflate-raw");
	throw new Error(`Compression method ${e.method ?? "?"} is not supported`);
}

export async function readText(zip: Zip, name: string): Promise<string | undefined> {
	const e = zip.entries.find((x) => x.name === name);
	return e ? new TextDecoder().decode(await readEntry(zip, e)) : undefined;
}

export const gunzip = (b: Uint8Array) => inflate(b, "gzip");

export function listTar(b: Uint8Array): Entry[] {
	const ascii = (o: number, n: number) => String.fromCharCode(...b.subarray(o, o + n)).replace(/\0.*$/s, "");
	const entries: Entry[] = [];
	let longName = "";
	for (let p = 0; p + 512 <= b.length; ) {
		if (b[p] === 0) break;
		const size = parseInt(ascii(p + 124, 12).trim() || "0", 8);
		const type = String.fromCharCode(b[p + 156]);
		const prefix = ascii(p + 257, 5) === "ustar" ? ascii(p + 345, 155) : "";
		const name = longName || (prefix ? `${prefix}/` : "") + ascii(p, 100);
		const body = p + 512;
		longName = "";
		if (type === "L") longName = ascii(body, size);
		else if (type !== "x" && type !== "g") entries.push({ name: type === "5" && !name.endsWith("/") ? `${name}/` : name, size });
		p = body + Math.ceil(size / 512) * 512;
	}
	return entries;
}

const PREVIEW = /(^|\/)(thumbnail|preview|quicklook\/thumbnail|icon@2x|icon|logo)[^/]*\.(png|jpe?g|gif|webp)$/i;

export function previewEntry(entries: Entry[]): Entry | undefined {
	return entries.filter((e) => PREVIEW.test(e.name)).sort((a, b) => b.size - a.size)[0];
}
