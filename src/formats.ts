export type Kind = "auto" | "csv" | "html" | "image" | "raster" | "media" | "font" | "model" | "geo" | "zip" | "archive" | "pdf" | "sheet" | "word" | "cad";

export const SECTIONS: [string, string][] = [
	["Text Files", "doc docx eml msg odt pages rtf tex txt wpd"],
	["Data Files", "aae bin csv dat key log mpp obb ppt pptx rpt tar vcf xml"],
	["Audio Files", "aif flac m3u m4a mid mp3 ogg wav wma"],
	["Video Files", "3gp asf avi flv m4v mov mp4 mpg swf ts vob wmv"],
	["3D Image Files", "3dm 3ds blend dae fbx max obj"],
	["Raster Image Files", "bmp dcm dds djvu gif heic jpg png psd tga tif"],
	["Vector Image Files", "ai cdr emf eps ps sketch svg vsdx"],
	["Page Layout Files", "indd oxps pdf pmd pub qxp xps"],
	["Spreadsheet Files", "numbers ods xlr xls xlsx"],
	["Database Files", "accdb crypt14 db mdb odb pdb sql sqlite"],
	["Executable Files", "apk app bat bin cmd com exe ipa jar run sh"],
	["Game Files", "bin dem gam gba nes pak pkg rom sav"],
	["CAD Files", "dgn dwg dxf step stl stp"],
	["GIS Files", "gpx kml kmz osm"],
	["Web Files", "asp aspx cer cfm csr css html js json jsp php xhtml"],
	["Plugin Files", "crx ecf plugin safariextz xpi"],
	["Font Files", "fnt otf ttf woff woff2"],
	["System Files", "ani cab cpl cur deskthemepack dll dmp drv icns ico lnk reg sys"],
	["Settings Files", "cfg ini pkg set"],
	["Encoded Files", "asc bin enc mim uue"],
	["Compressed Files", "7z cbr deb gz pkg rar rpm tar.gz xapk zip zipx"],
	["Disk Image Files", "bin dmg img iso mdf rom vcd"],
	["Developer Files", "appx c class config cpp cs go h java kt lua m md pl py rb rs sb3 sln swift unity vb vcxproj xcodeproj yml"],
	["Backup Files", "abk arc bak tmp"],
	["Misc Files", "crdownload ics msi nomedia part pkpass srt torrent"],
];

const KINDS: Partial<Record<Kind, string>> = {
	csv: "csv tsv",
	html: "html htm xhtml",
	image: "ico cur ani heic",
	raster: "tga tif tiff",
	media: "aif aiff wma mp3 wav flac ogg m4a opus 3gp asf avi flv m4v mpg mpeg vob wmv ts",
	font: "otf ttf woff woff2",
	model: "3ds dae fbx obj stl ply",
	cad: "dxf dwg",
	geo: "gpx kml osm",
	sheet: "xlsx xlsm xls ods numbers",
	word: "docx",
	pdf: "pdf",
};

const LANG: Record<string, string> = {
	js: "javascript", ts: "typescript", py: "python", pl: "perl", kt: "kotlin", cs: "csharp", h: "c", rs: "rust",
	m: "objectivec", vb: "vbnet", bat: "batch", cmd: "batch", asp: "aspnet", aspx: "aspnet", yml: "yaml",
	sh: "bash", run: "bash", tex: "latex", reg: "ini", cfg: "ini", set: "ini", unity: "yaml",
	aae: "xml", config: "xml", vcxproj: "xml", kml: "xml", gpx: "xml", osm: "xml", jsp: "xml", cfm: "xml",
};

export const kindByExt = new Map<string, Kind>(
	Object.entries(KINDS).flatMap(([kind, exts]) => exts.split(" ").map((e): [string, Kind] => [e, kind as Kind])),
);

export function extensionsOf(name: string): string[] {
	const parts = name.toLowerCase().split(".").slice(1);
	return parts.map((_, i) => parts.slice(i).join("."));
}

export function sectionsOf(name: string): string[] {
	const exts = extensionsOf(name);
	const hit = exts.find((e) => SECTIONS.some(([, list]) => list.split(" ").includes(e)));
	return hit ? SECTIONS.filter(([, list]) => list.split(" ").includes(hit)).map(([s]) => s) : [];
}

export function kindOf(ext: string): Kind {
	return kindByExt.get(ext.toLowerCase()) ?? "auto";
}

export function langOf(ext: string): string {
	const e = ext.toLowerCase();
	return LANG[e] ?? e;
}

export function allExtensions(): string[] {
	const exts = SECTIONS.flatMap(([, list]) => list.split(" ")).concat([...kindByExt.keys()]);
	return [...new Set(exts.map((e) => e.split(".").pop() ?? e))];
}

const MIME: Record<string, string> = {
	png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", bmp: "image/bmp",
	svg: "image/svg+xml", tif: "image/tiff", tiff: "image/tiff", ico: "image/x-icon", cur: "image/x-icon", heic: "image/heic",
	emf: "image/emf", wmf: "image/wmf",
	aif: "audio/aiff", aiff: "audio/aiff", wma: "audio/x-ms-wma", mp3: "audio/mpeg", wav: "audio/wav", flac: "audio/flac",
	ogg: "audio/ogg", m4a: "audio/mp4", opus: "audio/ogg", mid: "audio/midi",
	"3gp": "video/3gpp", asf: "video/x-ms-asf", avi: "video/x-msvideo", flv: "video/x-flv", m4v: "video/mp4",
	mpg: "video/mpeg", mpeg: "video/mpeg", vob: "video/mpeg", wmv: "video/x-ms-wmv", ts: "video/mp2t", webm: "video/webm",
};

export function mimeOf(name: string): string {
	return MIME[name.slice(name.lastIndexOf(".") + 1).toLowerCase()] ?? "application/octet-stream";
}
