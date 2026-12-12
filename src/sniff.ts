import type { Kind } from "./formats.ts";

export interface Detected { label: string; kind?: Kind }

type Rule = [offset: number, magic: string, label: string, kind?: Kind];

const RULES: Rule[] = [
	[0, "PK\x03\x04", "ZIP container", "zip"],
	[0, "PK\x05\x06", "ZIP container (empty)", "zip"],
	[0, "Cr24", "Chrome extension (CRX)", "zip"],
	[0, "%PDF", "PDF document", "pdf"],
	[0, "\x89PNG", "PNG image", "image"],
	[0, "\xFF\xD8\xFF", "JPEG image", "image"],
	[0, "GIF8", "GIF image", "image"],
	[0, "II*\x00", "TIFF image", "raster"],
	[0, "MM\x00*", "TIFF image", "raster"],
	[0, "8BPS", "Photoshop document"],
	[0, "\x00\x00\x01\x00", "Windows icon", "image"],
	[0, "\x00\x00\x02\x00", "Windows cursor", "image"],
	[0, "icns", "Apple icon"],
	[0, "DDS ", "DirectDraw surface"],
	[0, "AT&TFORM", "DjVu document"],
	[128, "DICM", "DICOM medical image"],
	[0, "BM", "Bitmap image", "image"],
	[0, "fLaC", "FLAC audio", "media"],
	[0, "OggS", "Ogg media", "media"],
	[0, "ID3", "MP3 audio", "media"],
	[0, "MThd", "MIDI sequence"],
	[0, "\x1A\x45\xDF\xA3", "Matroska / WebM video", "media"],
	[0, "\x30\x26\xB2\x75", "Windows Media (ASF)", "media"],
	[0, "FLV", "Flash video", "media"],
	[0, "FWS", "Flash movie (SWF)"],
	[0, "CWS", "Flash movie (SWF, compressed)"],
	[0, "\x00\x00\x01\xBA", "MPEG program stream", "media"],
	[0, "\x1F\x8B", "Gzip compressed", "archive"],
	[257, "ustar", "Tar archive", "archive"],
	[0, "7z\xBC\xAF\x27\x1C", "7-Zip archive"],
	[0, "Rar!", "RAR archive"],
	[0, "!<arch>", "Unix ar archive (deb)"],
	[0, "\xED\xAB\xEE\xDB", "RPM package"],
	[0, "MSCF", "Windows cabinet"],
	[0, "xar!", "XAR archive"],
	[0, "MZ", "Windows executable (PE)"],
	[0, "\x7FELF", "Linux executable (ELF)"],
	[0, "\xCA\xFE\xBA\xBE", "Java class / Mach-O universal"],
	[0, "\xCF\xFA\xED\xFE", "Mach-O executable"],
	[0, "dex\n", "Android Dalvik executable"],
	[0, "SQLite format 3\x00", "SQLite database"],
	[0, "\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1", "OLE2 compound file (old Office, MSI)"],
	[0, "\x00\x01\x00\x00Standard ACE DB", "Access database (ACCDB)"],
	[0, "\x00\x01\x00\x00Standard Jet DB", "Access database (MDB)"],
	[0, "{\\rtf", "Rich Text Format"],
	[0, "wOFF", "WOFF font", "font"],
	[0, "wOF2", "WOFF2 font", "font"],
	[0, "OTTO", "OpenType font", "font"],
	[0, "\x00\x01\x00\x00\x00", "TrueType font", "font"],
	[0, "Kaydara FBX Binary", "FBX 3D model (binary)", "model"],
	[0, "BLENDER", "Blender scene"],
	[0, "glTF", "glTF binary model"],
	[0, "\x89HDF", "HDF5 data"],
	[0x8001, "CD001", "ISO 9660 disc image"],
	[0, "NES\x1A", "NES ROM"],
	[0, "L\x00\x00\x00\x01\x14\x02\x00", "Windows shortcut"],
	[0, "RIFF", "RIFF container"],
	[0, "FORM", "IFF container"],
	[0, "%!PS", "PostScript"],
	[0, "\xC5\xD0\xD3\xC6", "Encapsulated PostScript (binary header)"],
	[0, "d8:announce", "BitTorrent metainfo"],
	[0, "BEGIN:VCALENDAR", "iCalendar"],
	[0, "BEGIN:VCARD", "vCard"],
	[0, "-----BEGIN ", "PEM / ASCII-armored text"],
	[0, "<?xml", "XML document"],
];

const RIFF: Record<string, Detected> = {
	WAVE: { label: "WAV audio", kind: "media" },
	AVI: { label: "AVI video", kind: "media" },
	WEBP: { label: "WebP image", kind: "image" },
	ACON: { label: "Animated cursor", kind: "image" },
	CDR: { label: "CorelDRAW drawing" },
};

function at(b: Uint8Array, off: number, magic: string): boolean {
	if (b.length < off + magic.length) return false;
	for (let i = 0; i < magic.length; i++) if (b[off + i] !== magic.charCodeAt(i)) return false;
	return true;
}

function ascii(b: Uint8Array, off: number, len: number): string {
	return String.fromCharCode(...b.subarray(off, off + len));
}

export function sniff(b: Uint8Array): Detected | undefined {
	if (b.length >= 12 && ascii(b, 4, 4) === "ftyp") {
		const brand = ascii(b, 8, 4);
		if (/^(heic|heix|mif1|msf1|avif)/.test(brand)) return { label: `HEIF image (${brand.trim()})`, kind: "image" };
		if (brand.startsWith("qt")) return { label: "QuickTime movie", kind: "media" };
		if (brand.startsWith("M4A")) return { label: "MPEG-4 audio", kind: "media" };
		return { label: `MPEG-4 media (${brand.trim()})`, kind: "media" };
	}
	if (b.length > 188 && b[0] === 0x47 && b[188] === 0x47) return { label: "MPEG transport stream", kind: "media" };
	if (b.length >= 2 && b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && (b[1] & 0x06) !== 0) return { label: "MPEG audio", kind: "media" };
	for (const [off, magic, label, kind] of RULES) {
		if (!at(b, off, magic)) continue;
		if (magic === "RIFF" || magic === "FORM") {
			const sub = ascii(b, 8, 4).replace(/[\s\0]+$/, "");
			if (magic === "FORM") return sub.startsWith("AIF") ? { label: "AIFF audio", kind: "media" } : { label: `IFF ${sub}` };
			return RIFF[sub] ?? (sub.startsWith("CDR") ? RIFF.CDR : { label: `RIFF ${sub}` });
		}
		return { label, kind };
	}
	return undefined;
}

export function decodeText(b: Uint8Array): string {
	if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b.subarray(2));
	if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b.subarray(2));
	return new TextDecoder("utf-8").decode(b).replace(/^\uFEFF/, "");
}

export function looksText(b: Uint8Array): boolean {
	if ((b[0] === 0xff && b[1] === 0xfe) || (b[0] === 0xfe && b[1] === 0xff)) return true;
	const sample = b.subarray(0, 8192);
	let odd = 0;
	for (const c of sample) {
		if (c === 0) return false;
		if (c < 9 || (c > 13 && c < 32 && c !== 27)) odd++;
	}
	if (odd > sample.length * 0.02) return false;
	return !decodeText(sample).slice(0, -4).includes("�");
}

export function strings(b: Uint8Array, min = 4, max = 400): string[] {
	const out: string[] = [];
	const seen = new Set<string>();
	const push = (s: string) => {
		const t = s.trim();
		if (t.length >= min && !seen.has(t)) { seen.add(t); out.push(t); }
	};
	const printable = (c: number) => (c >= 32 && c < 127) || c === 9;
	let run = "";
	for (let i = 0; i < b.length && out.length < max; i++) {
		if (printable(b[i])) run += String.fromCharCode(b[i]);
		else { push(run); run = ""; }
	}
	push(run);
	run = "";
	for (let i = 0; i + 1 < b.length && out.length < max; i += 2) {
		const c = b[i] | (b[i + 1] << 8);
		if (b[i + 1] === 0 ? printable(c) : c >= 0x0e00 && c <= 0x0e7f) run += String.fromCharCode(c);
		else { push(run); run = ""; }
	}
	push(run);
	return out.slice(0, max);
}

export function hexDump(b: Uint8Array, len = 256): string {
	const lines: string[] = [];
	for (let off = 0; off < Math.min(b.length, len); off += 16) {
		const row = b.subarray(off, Math.min(off + 16, b.length));
		const hex = [...row].map((c) => c.toString(16).padStart(2, "0")).join(" ").padEnd(47);
		const txt = [...row].map((c) => (c >= 32 && c < 127 ? String.fromCharCode(c) : ".")).join("");
		lines.push(`${off.toString(16).padStart(8, "0")}  ${hex}  |${txt}|`);
	}
	return lines.join("\n");
}
