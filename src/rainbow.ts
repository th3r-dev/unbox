import Rainbow from "./rainbow-global.ts";
import "rainbow-code/src/language/generic.js";
import "rainbow-code/src/language/c.js";
import "rainbow-code/src/language/coffeescript.js";
import "rainbow-code/src/language/csharp.js";
import "rainbow-code/src/language/css.js";
import "rainbow-code/src/language/d.js";
import "rainbow-code/src/language/go.js";
import "rainbow-code/src/language/haskell.js";
import "rainbow-code/src/language/html.js";
import "rainbow-code/src/language/java.js";
import "rainbow-code/src/language/javascript.js";
import "rainbow-code/src/language/json.js";
import "rainbow-code/src/language/lua.js";
import "rainbow-code/src/language/php.js";
import "rainbow-code/src/language/python.js";
import "rainbow-code/src/language/r.js";
import "rainbow-code/src/language/ruby.js";
import "rainbow-code/src/language/scheme.js";
import "rainbow-code/src/language/shell.js";
import "rainbow-code/src/language/smalltalk.js";
import "rainbow-code/src/language/sql.js";

export interface Token { from: number; to: number; name: string }

const LANGS: Record<string, string> = {
	bash: "shell", batch: "shell", powershell: "shell", typescript: "javascript", tsx: "javascript", jsx: "javascript",
	cpp: "c", h: "c", objectivec: "c", kotlin: "java", swift: "java", scala: "java", xml: "html", xhtml: "html",
	svg: "html", markup: "html", aspnet: "html", vbnet: "generic", perl: "ruby", rb: "ruby", js: "javascript", py: "python",
};

const KNOWN = new Set("generic c coffeescript csharp css d go haskell html java javascript json lua php python r ruby scheme shell smalltalk sql".split(" "));

export function rainbowLang(lang: string): string {
	const l = LANGS[lang] ?? lang;
	return KNOWN.has(l) ? l : "generic";
}

export function decodeMarkup(html: string): Token[] {
	const tokens: Token[] = [];
	const stack: string[] = [];
	let pos = 0;
	let start = 0;
	const flush = (end: number) => {
		if (end > start && stack.length) tokens.push({ from: start, to: end, name: stack[stack.length - 1] });
		start = end;
	};
	for (let i = 0; i < html.length; ) {
		if (html.startsWith("<span", i)) {
			flush(pos);
			const close = html.indexOf(">", i);
			const cls = /class="([^"]*)"/.exec(html.slice(i, close))?.[1] ?? "";
			stack.push(cls.split(/[\s.]/)[0] || "token");
			i = close + 1;
		} else if (html.startsWith("</span>", i)) {
			flush(pos);
			stack.pop();
			i += 7;
		} else if (html[i] === "&") {
			const end = html.indexOf(";", i);
			i = end > i && end - i < 8 ? end + 1 : i + 1;
			pos++;
		} else {
			i++;
			pos++;
		}
	}
	flush(pos);
	return tokens;
}

const CHUNK = 4000;
const LONG_LINE = 1000;
const BUDGET_MS = 150;

export function highlight(code: string, lang: string, budget = BUDGET_MS): Token[] {
	const color = Rainbow.colorSync;
	if (!color) return [];
	const name = rainbowLang(lang);
	const tokens: Token[] = [];
	const deadline = performance.now() + budget;
	let start = 0;
	while (start < code.length && performance.now() < deadline) {
		let end = Math.min(code.length, start + CHUNK);
		if (end < code.length) {
			const nl = code.lastIndexOf("\n", end);
			end = nl > start ? nl + 1 : end;
		}
		const lines = code.slice(start, end).split("\n");
		let offset = start;
		let piece = "";
		let pieceAt = start;
		const flush = () => {
			if (piece) for (const t of decodeMarkup(color(piece, name))) tokens.push({ from: t.from + pieceAt, to: t.to + pieceAt, name: t.name });
			piece = "";
		};
		for (const line of lines) {
			if (line.length > LONG_LINE) { flush(); pieceAt = offset + line.length + 1; }
			else { if (!piece) pieceAt = offset; piece += `${line}\n`; }
			offset += line.length + 1;
		}
		flush();
		start = end;
	}
	return tokens;
}
