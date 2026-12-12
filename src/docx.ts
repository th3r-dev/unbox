import "@docx-editor.dev/core/styles/editor.css";
import { DocxEditor, type DocxEditorRef } from "@docx-editor.dev/react";
import { Notice } from "obsidian";
import { createElement, createRef } from "react";
import { createRoot } from "react-dom/client";
import { type Ctx, button, stamp, toolbar } from "./ctx.ts";

export function showDocx(c: Ctx): void {
	const ref = createRef<DocxEditorRef>();
	let dirty = false;
	let touched = false;
	const save = async () => {
		const out = await ref.current?.save();
		if (!out) { new Notice("Could not save the document."); return; }
		await c.save(new Uint8Array(out));
		dirty = false;
		c.status(`Saved ${stamp()}`);
	};
	if (c.edit) {
		const bar = toolbar(c.body);
		button(bar, "save", "Save", save, "Save");
		bar.createSpan({ cls: "bucket-sort-note", text: "Press Save (or Ctrl/Cmd+S) to write the .docx." });
	}
	const host = c.body.createDiv({ cls: "bucket-sort-docx" });
	host.addEventListener("keydown", (e) => {
		if (c.edit && (e.metaKey || e.ctrlKey) && e.key === "s") { e.preventDefault(); e.stopPropagation(); void save(); }
	}, true);
	for (const type of ["keydown", "pointerdown", "paste", "drop"]) host.addEventListener(type, () => { touched = true; }, true);
	const root = createRoot(host);
	root.render(createElement(DocxEditor, {
		ref,
		document: c.bytes.slice(),
		mode: c.edit ? "edit" : "view",
		title: c.file.basename,
		localFonts: "off",
		fonts: [],
		onSave: () => void save(),
		onChange: () => { if (c.edit && touched && !dirty) { dirty = true; c.status("Unsaved changes"); } },
	}));
	c.owner.register(() => {
		if (dirty) new Notice(`${c.file.name}: unsaved document changes were dropped.`);
		root.unmount();
	});
}
