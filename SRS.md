# SRS: bucket-sort

## 1. Purpose
Obsidian opens Markdown, PDF and the usual image, audio and video types. Every other file in a vault
shows nothing, or isn't listed at all. bucket-sort answers one question: can one plugin give every
format on [fileinfo.com's common list](https://fileinfo.com/filetypes/common) a useful preview, in
its own tab and as a `![[file.ext]]` embed, and say what the file is when it can't show it?

## 2. Scope
- In scope: the 25 sections of the fileinfo common list; open a file in a tab; embed it in a note; a
  header with the section, size and detected format; links to fileinfo and to a prefilled issue.
- Out of scope for 0.1.0: editing files, full Office layout (text only), legacy binary Office
  rendering (text found in the file instead), databases beyond their visible text, archive formats
  other than zip, tar and gzip, more than one sample per section.

## 3. Background
- `registerExtensions` + a `FileView` opens a file in a tab. `app.embedRegistry` (internal) creates
  embeds. It expects a `Component` with `loadFile()`; this was checked in Obsidian 1.13.7 against the
  built-in image embed.
- Extensions Obsidian already handles are skipped by asking `viewRegistry.isExtensionRegistered`, so
  no list of Obsidian's own formats is hard-coded and native viewers stay.
- Content first: file signatures decide the viewer before the extension does (a `.ts` file may be
  TypeScript or an MPEG transport stream).
- Reuse: Obsidian's code blocks for highlighting, `loadPdfJs` for PDF-based files, the browser's
  `DecompressionStream` for zip and gzip, `FontFace` for fonts, and three.js for 3D, TIFF and TGA.

## 4. Functional requirements
- FR-1: Every extension in the 25 sections that Obsidian doesn't already handle shall open in the
  plugin's view and embed. Multi-part extensions (`tar.gz`) register by their last part.
- FR-2: The viewer shall be chosen by file signature first, then by the extension table, then by a
  text check.
- FR-3: The header shall show the file name, its fileinfo sections, its size and the detected format,
  with links to the fileinfo page and to a prefilled GitHub issue that never includes file content.
- FR-4: ZIP-based files shall list their entries, show an embedded preview image if there is one, and
  show the text (docx, pptx, odt) or the first sheet (xlsx, ods) of Office and OpenDocument files.
- FR-5: tar and gzip files shall be unpacked and listed, or shown as text.
- FR-6: 3D files (obj, stl, fbx, dae, 3ds, ply) shall show in a 3D view you can turn and zoom.
- FR-7: TIFF and TGA images shall be decoded and drawn. AIFF shall be converted to WAV and played.
- FR-8: CSV shall show as a table, HTML in a sandboxed frame with no scripts or network, fonts as a
  specimen, and GPX, KML and OSM as a map.
- FR-9: When there's no viewer or the viewer fails, the preview shall show the reason, the text found
  in the file and a hex dump of the first 256 bytes.
- FR-10: Files over 64 MB shall not be read; audio and video still stream from the vault.

## 5. Non-functional
- NFR-1: No network access at runtime; the HTML frame's CSP blocks remote loads.
- NFR-2: Everything a preview creates (WebGL context, object URLs, fonts) is released when the tab
  or embed closes.
- NFR-3: Lint clean under `eslint-plugin-obsidianmd`, `npm audit` clean.

## 6. Assumptions (made without asking)
- Name `bucket-sort`: each fileinfo section is a bucket, and the name follows cap-sort and heap-sort.
- "Dynamic" means one table drives registration and viewer choice, and content sniffing picks the
  viewer. Adding a format is a table entry.
- "Feedback for file format" means the header (what it is, what it looks like) plus the
  suggest-a-preview link.
- Samples come from file-format-commons first, then public sources. The Backup section has no sample
  because no meaningful public `.bak`, `.tmp`, `.arc` or `.abk` was found.
- `isDesktopOnly: false`, but 0.1.0 has only been tested on the desktop app.
