import esbuild from "esbuild";
import { readFileSync, rmSync, writeFileSync } from "node:fs";

const prod = process.argv[2] === "production";
// MP3, FLAC, Vorbis, Opus and AAC/MP4 decode in the browser (wave.ts); only these need a bundled decoder.
const CODECS = new Set(["wav", "aiff", "wma", "qoa", "caf"]);

const trimAudio = {
	name: "trim-audio-codecs",
	setup(build) {
		build.onResolve({ filter: /^@audio\/decode-/ }, (args) => {
			const codec = args.path.slice("@audio/decode-".length);
			return CODECS.has(codec) ? undefined : { path: args.path, external: true };
		});
	},
};

const nodeStubs = {
	name: "node-stubs",
	setup(build) {
		build.onResolve({ filter: /^(fs|fs\/promises|node:fs|stream|node:stream|url|node:url|path|node:path)$/ }, () => ({ path: new URL("src/stubs/empty.ts", import.meta.url).pathname }));
	},
};

const harfbuzz = {
	name: "harfbuzz-without-top-level-await",
	setup(build) {
		const patch = (path, from, to) => {
			const src = readFileSync(path, "utf8");
			if (!src.includes(from)) throw new Error(`harfbuzz patch no longer matches ${path}`);
			return { contents: src.replace(from, to), loader: "js" };
		};
		build.onLoad({ filter: /@docx-editor\.dev[\\/]core[\\/]dist[\\/].*\.js$/ }, (args) => {
			const src = readFileSync(args.path, "utf8");
			if (src.includes("Rr(await Ot());")) {
				return patch(args.path, "Rr(await Ot());", 'import __hbWasm from "./harfbuzz.wasm"; export const __ready = Ot({ wasmBinary: __hbWasm }).then(Rr);');
			}
			if (src.includes(".then(e=>{let t=e.versionString();")) {
				return patch(args.path, ".then(e=>{let t=e.versionString();", ".then(async e=>{await e.__ready;let t=e.versionString();");
			}
			return undefined;
		});
	},
};

const SCRIPT_EL = /\b[\w$]+\.createElement\(\s*["'`]script["'`]\s*\)/g;
const noScriptResources = {
	name: "react-dom-without-script-resources",
	setup(build) {
		// ExcelJS's setImmediate and asap fallbacks for old Internet Explorer feature-test a <script>.
		// Electron takes an earlier branch; with a <div> the test is simply false.
		build.onLoad({ filter: /exceljs[\\/]dist[\\/]exceljs\.min\.js$/ }, (args) => {
			const src = readFileSync(args.path, "utf8");
			if (!src.match(SCRIPT_EL)) throw new Error(`exceljs script patch no longer matches ${args.path}`);
			return { contents: src.replace(/createElement\("script"\)/g, 'createElement("div")'), loader: "js" };
		});
		build.onLoad({ filter: /react-dom[\\/]cjs[\\/]react-dom-client\.(production|development)\.js$/ }, (args) => {
			const src = readFileSync(args.path, "utf8");
			if (!src.match(SCRIPT_EL)) throw new Error(`react-dom script patch no longer matches ${args.path}`);
			return { contents: src.replace(SCRIPT_EL, '(() => { throw new Error("unbox: script resources are disabled"); })()'), loader: "js" };
		});
		build.onEnd((result) => {
			if (result.errors.length) return;
			const hits = readFileSync("main.js", "utf8").match(/createElement\(\s*["'`]script["'`]\s*\)/g);
			// thrown, not pushed onto result.errors: a pushed error is neither printed nor fails the build
			if (hits) throw new Error(`main.js creates <script> elements (${hits.length}x); the Obsidian review rejects that`);
		});
	},
};

const styles = {
	name: "styles",
	setup(build) {
		build.onEnd((result) => {
			if (result.errors.length) return;
			const bundled = (() => { try { return readFileSync("main.css", "utf8"); } catch { return ""; } })();
			writeFileSync("styles.css", `${readFileSync("src/styles.css", "utf8")}\n${bundled}`);
			rmSync("main.css", { force: true });
		});
	},
};

const ctx = await esbuild.context({
	entryPoints: ["src/main.ts"],
	bundle: true,
	external: ["obsidian", "electron", "@codemirror/*", "@lezer/*"],
	format: "cjs",
	target: "es2022",
	platform: "browser",
	sourcemap: prod ? false : "inline",
	minify: prod,
	logLevel: "info",
	metafile: Boolean(process.env.META),
	outfile: "main.js",
	define: { "process.env.NODE_ENV": prod ? '"production"' : '"development"' },
	loader: { ".wasm": "binary", ".woff2": "dataurl", ".woff": "dataurl", ".ttf": "dataurl", ".png": "dataurl", ".svg": "dataurl" },
	plugins: [trimAudio, nodeStubs, harfbuzz, noScriptResources, styles],
});
if (prod) {
	const result = await ctx.rebuild();
	if (process.env.META) writeFileSync(process.env.META, JSON.stringify(result.metafile));
	await ctx.dispose();
} else { await ctx.watch(); }
