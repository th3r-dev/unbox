import "@docx-editor.dev/core/styles/editor.css";
import { DocxEditor, type DocxEditorRef } from "@docx-editor.dev/react";
import { Notice } from "obsidian";
import { createElement, createRef } from "react";
import { createRoot } from "react-dom/client";
import { type Ctx, button, dockStatus, toolbar } from "./ctx.ts";

export function showDocx(c: Ctx): void {
	const ref = createRef<DocxEditorRef>();
	let dirty = false;
	let touched = false;
	let saveButton: HTMLButtonElement | undefined;
	const markDirty = (on: boolean) => {
		dirty = on;
		if (saveButton) saveButton.disabled = !on;
	};
	const save = async () => {
		c.status("busy");
		const out = await ref.current?.save();
		if (!out) { c.status("error"); new Notice("Could not save the document."); return; }
		await c.save(new Uint8Array(out));
		markDirty(false);
		c.status("saved");
	};
	if (c.edit) {
		const bar = toolbar(c.body, "Document actions");
		saveButton = button(bar, "save", "Save (Ctrl/Cmd+S)", save, { text: "Save", cta: true });
		saveButton.disabled = true;
		dockStatus(c, bar);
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
		onChange: () => { if (c.edit && touched && !dirty) { markDirty(true); c.status("dirty"); } },
	}));
	c.owner.register(() => {
		if (dirty) new Notice(`${c.file.name}: unsaved document changes were dropped.`);
		root.unmount();
	});
}
