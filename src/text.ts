import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { highlightSelectionMatches, searchKeymap } from "@codemirror/search";
import { EditorState, type Extension, RangeSetBuilder, StateEffect } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate, drawSelection, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from "@codemirror/view";
import { highlight } from "./rainbow.ts";
import { settings } from "./prefs.ts";

const COLORS = 6;
const MAX_SYNTAX = 300_000;
const MAX_BRACKETS = 1_000_000;

export function indentUnit(text: string): { tab: boolean; size: number } {
	let tabs = 0;
	let spaced = 0;
	let smallest = Infinity;
	for (const line of text.split("\n", 5000)) {
		const lead = /^[ \t]*/.exec(line)?.[0] ?? "";
		if (!lead || lead.length === line.length) continue;
		if (lead[0] === "\t") tabs++;
		else { spaced++; if (lead.length > 1) smallest = Math.min(smallest, lead.length); }
	}
	if (tabs > spaced) return { tab: true, size: 1 };
	return { tab: false, size: Number.isFinite(smallest) ? Math.min(smallest, 8) : 4 };
}

export function indentLevels(lead: string, unit: { tab: boolean; size: number }): [number, number][] {
	const out: [number, number][] = [];
	for (let i = 0; i < lead.length; ) {
		if (lead[i] === "\t") { out.push([i, i + 1]); i++; continue; }
		const chunk = lead.slice(i, i + unit.size);
		if (unit.tab || chunk.length < unit.size || chunk.includes("\t")) break;
		out.push([i, i + unit.size]);
		i += unit.size;
	}
	return out;
}

const OPEN = "([{";
const CLOSE = ")]}";

export function bracketDepths(text: string, from: number, to: number): [number, number][] {
	const out: [number, number][] = [];
	let depth = 0;
	for (let i = 0; i < to && i < text.length; i++) {
		const ch = text[i];
		if (OPEN.includes(ch)) { if (i >= from) out.push([i, depth]); depth++; }
		else if (CLOSE.includes(ch)) { depth = Math.max(0, depth - 1); if (i >= from) out.push([i, depth]); }
	}
	return out;
}

const marks = Array.from({ length: COLORS }, (_, i) => ({
	indent: Decoration.mark({ class: `bs-ind bs-c-${i}` }),
	bracket: Decoration.mark({ class: `bs-br bs-c-${i}` }),
}));
const tokenMarks = new Map<string, Decoration>();
const tokenMark = (name: string) => {
	let m = tokenMarks.get(name);
	if (!m) { m = Decoration.mark({ class: `bs-tok bs-tok-${name.replace(/[^\w-]/g, "")}` }); tokenMarks.set(name, m); }
	return m;
};

const rainbow = ViewPlugin.fromClass(class {
	decorations: DecorationSet;
	constructor(view: EditorView) { this.decorations = this.build(view); }
	update(u: ViewUpdate) { if (u.docChanged || u.viewportChanged) this.decorations = this.build(u.view); }
	build(view: EditorView): DecorationSet {
		const doc = view.state.doc;
		const text = doc.toString();
		const unit = indentUnit(text);
		const ranges: [number, number, Decoration][] = [];
		for (const { from, to } of view.visibleRanges) {
			if (settings.rainbowIndent) {
				for (let pos = from; pos <= to; ) {
					const line = doc.lineAt(pos);
					const lead = /^[ \t]*/.exec(line.text)?.[0] ?? "";
					if (lead.length < line.length || line.length === 0) {
						indentLevels(lead, unit).forEach(([a, b], k) => ranges.push([line.from + a, line.from + b, marks[k % COLORS].indent]));
					}
					pos = line.to + 1;
				}
			}
			if (settings.rainbowBrackets && text.length <= MAX_BRACKETS) {
				for (const [at, depth] of bracketDepths(text, from, to)) ranges.push([at, at + 1, marks[depth % COLORS].bracket]);
			}
		}
		ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
		const b = new RangeSetBuilder<Decoration>();
		for (const [f, t, d] of ranges) b.add(f, t, d);
		return b.finish();
	}
}, { decorations: (v) => v.decorations });

const refresh = StateEffect.define<null>();

function syntax(lang: string): Extension {
	return ViewPlugin.fromClass(class {
		decorations: DecorationSet;
		timer = 0;
		view: EditorView;
		constructor(view: EditorView) { this.view = view; this.decorations = this.build(); }
		update(u: ViewUpdate) {
			if (u.transactions.some((t) => t.effects.some((e) => e.is(refresh)))) { this.decorations = this.build(); return; }
			if (!u.docChanged) return;
			this.decorations = this.decorations.map(u.changes);
			window.clearTimeout(this.timer);
			this.timer = window.setTimeout(() => this.view.dispatch({ effects: refresh.of(null) }), 300);
		}
		destroy() { window.clearTimeout(this.timer); }
		build(): DecorationSet {
			const text = this.view.state.doc.toString();
			const b = new RangeSetBuilder<Decoration>();
			if (text.length > MAX_SYNTAX) return b.finish();
			for (const t of highlight(text, lang)) b.add(t.from, t.to, tokenMark(t.name));
			return b.finish();
		}
	}, { decorations: (v) => v.decorations });
}

export interface TextEditor { view: EditorView; text(): string }

export function lineSeparator(text: string): string {
	const crlf = text.split("\r\n").length - 1;
	const cr = text.split("\r").length - 1 - crlf;
	const lf = text.split("\n").length - 1 - crlf;
	const top = Math.max(crlf, cr, lf);
	if (top === 0 || top === lf) return "\n";
	return top === crlf ? "\r\n" : "\r";
}

export function textEditor(parent: HTMLElement, doc: string, lang: string, editable: boolean, onChange?: (text: string) => void): TextEditor {
	const extensions: Extension[] = [
		drawSelection(),
		highlightSelectionMatches(),
		rainbow,
		EditorState.readOnly.of(!editable),
		EditorView.editable.of(editable),
		keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
		history(),
	];
	extensions.push(EditorState.lineSeparator.of(lineSeparator(doc)));
	if (settings.lineNumbers) extensions.push(lineNumbers());
	if (settings.wrap) extensions.push(EditorView.lineWrapping);
	if (settings.syntaxColors) extensions.push(syntax(lang));
	if (editable) extensions.push(highlightActiveLine(), ...(settings.lineNumbers ? [highlightActiveLineGutter()] : []));
	if (onChange) extensions.push(EditorView.updateListener.of((u) => { if (u.docChanged) onChange(u.state.doc.toString()); }));
	const view = new EditorView({ parent, state: EditorState.create({ doc, extensions }) });
	return { view, text: () => view.state.doc.toString() };
}
