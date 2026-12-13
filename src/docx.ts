import "@docx-editor.dev/core/styles/editor.css";
import { DocxEditor, type DocxEditorRef } from "@docx-editor.dev/react";
import { createElement, createRef } from "react";
import { createRoot } from "react-dom/client";
import { type Ctx, button, dockStatus, toolbar, track } from "./ctx.ts";
import { isDark } from "./prefs.ts";

const SAVE_DELAY = 1500;

export function showDocx(c: Ctx): void {
	const ref = createRef<DocxEditorRef>();
	let touched = false;
	let saveButton: HTMLButtonElement | undefined;
	const saves = c.edit ? track(c, async () => {
		const out = await ref.current?.save();
		if (!out) throw new Error("the Word editor returned no document");
		return new Uint8Array(out);
	}, SAVE_DELAY, (clean) => { if (saveButton) saveButton.disabled = clean; }) : undefined;
	if (saves) {
		const bar = toolbar(c.body, "Document actions");
		saveButton = button(bar, "save", "Save (Ctrl/Cmd+S)", () => saves.save(), { text: "Save", cta: true });
		saveButton.disabled = true;
		dockStatus(c, bar);
	}
	const host = c.body.createDiv({ cls: "unbox-docx" });
	// the editor reports a change while it lays the file out: count only changes after real input
	for (const type of ["keydown", "pointerdown", "paste", "drop"]) host.addEventListener(type, () => { touched = true; }, true);
	const root = createRoot(host);
	// the same document value on every render: a new one would make the editor load the file again
	const doc = c.bytes.slice();
	const paint = () => root.render(createElement(DocxEditor, {
		ref,
		document: doc,
		mode: c.edit ? "edit" : "view",
		title: c.file.basename,
		localFonts: "off",
		fonts: [],
		colorMode: isDark() ? "dark" : "light",
		onSave: () => void saves?.save(),
		onChange: () => { if (touched) saves?.changed(); },
	}));
	paint();
	c.retheme = paint;
	// unmount only after a save on close has read the document out of the editor
	c.owner.register(() => window.setTimeout(() => void (saves?.idle() ?? Promise.resolve()).finally(() => root.unmount())));
}
