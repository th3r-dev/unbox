# SRS: unbox

## 1. Purpose
Obsidian opens Markdown, PDF and the usual image, audio and video types. Every other file in a vault
shows nothing, or isn't listed at all. unbox answers one question: can one plugin give every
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
- Name `unbox`: it opens any file and shows what is inside. Renamed from bucket-sort in 0.4.0.
- "Dynamic" means one table drives registration and viewer choice, and content sniffing picks the
  viewer. Adding a format is a table entry.
- "Feedback for file format" means the header (what it is, what it looks like) plus the
  suggest-a-preview link.
- Samples come from file-format-commons first, then public sources. The Backup section has no sample
  because no meaningful public `.bak`, `.tmp`, `.arc` or `.abk` was found.
- `isDesktopOnly: false`, but 0.1.0 has only been tested on the desktop app.

## 7. 0.3.0: edit and read text easily

The ask, in the owner's words: "rainbow format to make text, woring, indent to look esily", "line
couter on text output", "configable", "pdf overide an obsidian viewer ... CURD an pdf file, page",
"make file like pdf, text, excel, word to editable", "html editor mode, preview mode", audio preview
with audiojs, image editing with Uppy, pastel colors from Color Hunt.

- FR-11: Text, code and settings files shall show in a code editor with rainbow indent levels,
  rainbow bracket depth and rainbow-code syntax colors, with a line number gutter and a line and
  character count. Each of these, and line wrapping, is a setting.
- FR-12: Text, code, CSV and HTML files shall have Preview and Edit modes. Edit saves to the file
  automatically 0.6 s after typing stops and keeps the file's line separator byte for byte. Files cut
  for size (over 200,000 characters) and UTF-16 files are not editable. Embeds stay read-only.
- FR-13: PDF files shall open in the plugin's PDF editor instead of Obsidian's (a setting gives
  `.pdf` back to Obsidian). Pages can be added, inserted from another PDF in the vault, duplicated,
  turned, moved and deleted, and text can be placed by clicking. Every change saves, with undo.
- FR-14: xlsx, xlsm, xls and ods shall open in a grid with sheet tabs; cells, rows, columns and
  sheets can be edited and saved in the same format. Formatting and formulas are not kept.
- FR-15: docx shall open in a Word editor (view and edit) and save back to .docx.
- FR-16: png, jpg, jpeg and webp can be cropped, turned and flipped from the "Edit image" command or
  the file menu, saved over the file or as a copy.
- FR-17: Audio the plugin opens (and, with a setting, mp3, wav, flac, ogg, m4a and opus) shall show
  a waveform with play, pause and click to seek, decoded with audiojs.
- FR-18: Colors come from three pastel palettes built from Color Hunt palettes, picked in settings.

Libraries: CodeMirror 6 (Obsidian's own copy), rainbow-code, pdf-lib, node-xlsx, @docx-editor.dev
(Apache-2.0), @uppy/core and @uppy/image-editor, @audio/decode, React for the Word editor.

Assumptions for 0.3.0 (made without asking):
- SuperDoc was turned down by the owner because it is AGPL. `@docx-editor.dev/react` (Apache-2.0)
  is used instead. Its Pro packages are not.
- The `audio` package can't go into an Obsidian bundle (top-level await, Node imports), so its own
  decoder `@audio/decode` is used, with the common codecs only: wav, aiff, mp3, flac, vorbis, opus,
  aac/mp4, wma, qoa, caf.
- PDF and spreadsheet edits use pdf-lib and SheetJS (inside node-xlsx). Neither keeps signatures
  (PDF) or styling and formulas (spreadsheet); the editor says so.
- `main.js` grows to about 12.5 MB, mostly the Word editor (5 MB) and SheetJS (1.3 MB). Obsidian
  needs one file, so the editors are bundled and only run when first used.

## 8. 0.5.0: share notes with Share Note on a self-hosted server

The ask, in the owner's words: "0.5.0 need working as compactibilly test, mostly i was usage an
sharenote and i have an probblem to shared an file via shared note server with my selfhost server".

What the reproduction showed (Share Note 1.6.2, note-sx/server image of 2026-10-24, default 5 MB
limit, `Samples.md` with one embed per section):

- The share itself succeeds, but on the shared page every unbox embed is an empty rounded box with
  its content below it. unbox puts `<div>`s inside Obsidian's `<span class="internal-embed">` inside a
  `<p>`; Share Note re-parses the captured HTML, and the HTML parser moves the divs out of the `<p>`.
  The embed rules (`.unbox.is-embed .unbox-body`: height cap, inner scroll) and the palette colors
  stop applying, so the page grows to 85,000 px.
- Anything drawn on a `<canvas>` is blank: 3D models, TGA/TIFF images, the audio waveform. The font
  specimen falls back to the page font. Share Note copies HTML, not pixels or loaded fonts.
- Share Note uploads `<img>`/`<video>` sources. The server accepts html, css, jpg, jpeg, png, webp, svg,
  gif, webm and web fonts only, so the `.m4v` video and `.ico` icon get 415 Unsupported media type, and
  their `app://…/vault/…` source stays in the published HTML, showing the sharer's folder path.
- Pictures from in-memory blobs with no type (the docx thumbnail) are skipped by Share Note and break.

Requirements:

- FR-19: An embed's header and body shall sit in one wrapper `<div class="unbox is-embed">` that
  carries the embed classes, the file kind (`data-unbox-kind`) and the palette colors, so the
  wrapper survives Share Note's re-parse as one block and keeps its layout.
- FR-20: In an embed, every preview that is drawn (3D model, TGA/TIFF, waveform, font specimen, icon,
  video frame) shall also leave a hidden PNG still (`img.unbox-still`, a PNG data URL made while the preview
  draws, kept per file so a re-render shows it at once). On a
  shared page (`body.share-note-plugin`) the still and a one-line note show, and the live parts hide.
- FR-21: An embed shall not put a vault path in the page: media and icons in embeds load from typed
  blobs, never `app://` resource paths. No upload of a type the server refuses (no 415).
- FR-22: Blob pictures shall carry their MIME type (docx/xlsx thumbnails) so Share Note uploads them.
- FR-23: A compatibility test (`test/share-note/compat.mjs`, stdlib only) shall share a note through a
  logging proxy to a Share Note server and fail on: a failed share, any upload status ≥ 400, `app://`
  in the shared HTML, a drawn embed without an uploaded still, or HTML over 1 MB. `--selftest` checks
  the HTML rules against fixtures with no server.

Test matrix: every section sample, shared to the self-hosted server as a short link and as an
encrypted link; the shared page opened in a browser and looked at.

Assumptions for 0.5.0 (made without asking):
- Share Note has no API for other plugins, so unbox shapes its own HTML instead of hooking Share Note.
- Stills are made for embeds only: Share Note shares notes, and tabs are never captured.
- Audio and non-webm video can't be shared (the server refuses the types), so the shared page shows
  a still and says the file plays in Obsidian.
- Obsidian's own embeds (PDF, mp4, mp3, png) are Obsidian's, not unbox's, and are left as they are.

Result (0.5.0): the compatibility test passes for short and encrypted links, on the reused server and
on a new empty one (25 uploads, 23 unbox embeds, no upload refused, no `app://` path). Every still
loads on the shared page with drawn pixels (3D models, TIFF, waveform, video frame, font, icon).

Found in Share Note, reported and not fixed here:
- When an upload fails (for example 415 for `.m4v` or `.ico`), Share Note keeps the element's
  original `app://<id>/<full folder path>` source in the published page, so the sharer's folder
  path becomes public. unbox embeds no longer use `app://` sources, but any other plugin or
  Obsidian embed of an unsupported type still leaks it.
- Pictures whose type Share Note doesn't know are skipped without a notice; the page then shows a
  broken image, with nothing in Obsidian to say so.
- Live media left in the page keep their `blob:app://` source, so a browser opening the shared page
  logs "Not allowed to load local resource" for each one (hidden, harmless).

## 9. 0.6.0: editing that works like the apps people know (#40)

The ask, in the owner's words: "default on tab was preview only, need working default mode by edit",
icons on the header links, "when user was setting up an plugin without reload, plugin not work until
user reload app", "hotkey to save and autosave", "sheet editor ... basic feature like google sheet,
excel on holding multiple cell, color format", "editor ... light / dark mode, by default it follows
obsidian, but docs need override their css", "tools on sheet editor ... layout like docs as
standardization", "edit mode on ![[...]] ... but this mode closed by default".

What the code showed:

- Files opened in a tab started in Preview, except PDF.
- `render` in the settings header ran on every refresh and added another logo (fixed in 0.5.3).
- Settings redraw open tabs only. Embeds in open notes keep the old settings, and a note rendered
  before the plugin loaded shows its `![[file.ext]]` as a plain link until the note is reopened.
  Turning "Open PDF files here" on or off doesn't change PDF tabs that are already open.
- Text saved on its own; the spreadsheet and the Word editor saved only with their Save button or
  Cmd/Ctrl+S, and closing the tab dropped unsaved changes with a notice.
- The grid edits one cell at a time and saves values only, through SheetJS, which can't write styles.
- Obsidian's `button:not(.clickable-icon)` rule (specificity 0,1,1) beats the Word editor's own button
  classes (0,1,0), so its toolbar buttons get Obsidian's dark button fill on a light editor.
- Obsidian sets its color variables (`--background-primary` and the rest) on `body`, from base colors
  set by `.theme-light` / `.theme-dark`. A nested `.theme-light` class changes the base colors but not
  the variables built from them, so a forced theme has to set those variables itself.

Requirements:

- FR-24: Files that can be edited shall open in Edit mode, unless the setting "Open files in" is
  Preview. The Preview/Edit switch stays.
- FR-25: The header shall be one row: the file name (embeds only; a tab has it in its title bar),
  its kind and size in muted text, then (at the end) the save status, the Preview/Edit switch and an
  info button. The info button opens a menu with the content type,
  "About .ext" (info icon) and "Suggest a better preview" (message icon). The content type shows in
  the row, as a warning ("Read as PNG image"), only when it picked a different viewer than the
  extension, containers (zip, tar, gz) aside. Below 360px the size hides. (Revised after review: the
  three colored tags and the second row of underlined links read as noise.)
- FR-26: Changing a setting shall apply at once to every open unbox tab and embed. Enabling the plugin
  shall re-render open notes that embed a format unbox handles, and turning PDF or audio take-over on
  or off shall reopen tabs of those formats in the right viewer. No Obsidian reload.
- FR-27: Any redraw or close of an editor with unsaved changes shall save them first when Autosave is
  on; with Autosave off it keeps today's notice that the changes were dropped.
- FR-28: Every editor (text, CSV, HTML, spreadsheet, Word) shall save on Cmd/Ctrl+S while focus is in
  it, and through a "Save file" command. PDF and image edits already save on every change.
- FR-29: Setting "Autosave" (on by default): text saves 0.6 s, the spreadsheet 1 s and Word 1.5 s after
  the last change. Off: only Cmd/Ctrl+S, the command or the Save button save.
- FR-30: The spreadsheet shall select a range by dragging, Shift+click or Shift+arrow keys, a whole
  row or column from its header, and the whole sheet from the corner; arrow keys, Tab and Enter move
  the active cell; typing or Enter/F2/double-click edits it; Escape cancels the edit.
- FR-31: On a selected range: Delete/Backspace clears it; Cmd/Ctrl+C and X copy it as tab-separated
  text; Cmd/Ctrl+V pastes tab-separated text from the active cell, growing the sheet as needed.
- FR-32: On a selected range in .xlsx: bold, italic, text color, fill color and clear formatting, from
  the toolbar and Cmd/Ctrl+B and I. The grid shows these, including colors already in the file.
- FR-33: .xlsx files shall save with ExcelJS, keeping the formatting, formulas, column widths and
  merged cells already in the file. xlsm, xls and ods keep the values-only path; formatting buttons
  are disabled there with the reason in their label.
- FR-34: The spreadsheet shall have undo and redo (toolbar and Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z, Ctrl+Y)
  for 50 steps, and show the selected range's reference, and its sum and count when it has numbers.
- FR-35: Setting "Editor theme": Follow Obsidian (default), Light, Dark. A forced theme sets
  Obsidian's color variables on the unbox view itself; the Word editor gets the same mode through its
  `colorMode` prop. Changing the setting or Obsidian's theme applies without a redraw.
- FR-36: Obsidian's button styles shall not change the Word editor's buttons.
- FR-37: Editor toolbars share one layout, modelled on the Word editor's: one rounded bar; groups in
  the order history, formatting, insert, delete; a divider between groups; the status and Save at the
  end.
- FR-38: Setting "Edit in embeds" (off by default) gives `![[file]]` embeds the Preview/Edit switch
  and the same editors as a tab, starting in the "Open files in" mode.

Test matrix: `TEST_PLAN.md`, rows T-19 to T-24 (unit) and E-20 to E-31 (Obsidian over CDP).

Assumptions for 0.6.0 (made without asking):

- "Hotkey to save" is Cmd/Ctrl+S inside the editor plus a "Save file" command with no default
  hotkey; Obsidian's review asks plugins not to set default hotkeys, and Cmd/Ctrl+S is already
  Obsidian's own Save.
- ExcelJS 4.4.0 (MIT) is added for .xlsx only. Its browser build (948 KB) holds none of the Node zip
  and file-system modules npm audit flags; `overrides` move those to fixed versions, so `npm audit` stays
  clean (NFR-3). xlsm stays on SheetJS because ExcelJS would drop the macros.
- ExcelJS doesn't compute formulas. A cell keeps its formula and last result; an edited formula shows
  its last result, or nothing, until a spreadsheet app opens the file.
- "Color format" means text and fill color on a range, plus bold and italic. Number formats,
  borders, alignment, merged-cell editing, the fill handle and conditional formatting are out of scope.
- "Follow Obsidian" follows the app's light or dark mode. A community theme's colors apply in
  Follow mode; Light and Dark use Obsidian's default palette.
- With "Edit in embeds" on, edits in an embed save the same way as in a tab. Obsidian may redraw an
  embed when the note changes; FR-27 saves before that.

Council review (fallback: one reviewer, five lenses, run inline instead of ten subagents to keep the
cost down):

- Contrarian: FR-27 turns "dropped changes" into "saved changes", which changes what closing means.
  Accepted, and tied to Autosave: off keeps today's behavior.
- First principles: the bug in the screenshot is a CSS specificity fight, not a theme problem. FR-36
  keeps it apart from FR-35 so it is fixed even with the theme on Follow.
- Expansionist: a formula engine and a fill handle would make the grid feel complete. Rejected, out of
  scope; logged above.
- Outsider: "Save file" next to autosave is confusing unless the status says what happened. The
  status chip already says Unsaved, Saving and Saved hh:mm; no new UI.
- Executor: ExcelJS adds about 1 MB to a 12.5 MB main.js, and swapping the .xlsx path risks the
  files people already edit. Mitigation: T-21 round-trips a styled file with a formula, width and
  merge, and xlsm, xls and ods keep the old path.

Verdict: build as written. First move: the pure parts (save tracker, grid model, range and TSV) with
unit tests, then the views.

- FR-39: The text and fill color buttons shall open a swatch popover, not a text menu: 8 basic colors,
  the palette's colors, Custom (the system color picker) and None (removes the color). Each swatch
  has a name for its label and tooltip; the current color is ringed; Escape or a click outside
  closes it; the button's bar shows the last color.

Result (0.6.0): T-19 to T-24 and E-20 to E-33 pass on Obsidian 1.15.1. Evidence in
`docs/evidence/0.6.0/`.

Found while testing, and fixed:

- Obsidian's global hotkeys (Toggle bold, Toggle italic, Save) take Cmd/Ctrl+B, I and S before a
  view's own key handler. Editors now push a key `Scope` while focus is inside them, in tabs and in
  embeds.
- Obsidian shows `Menu` as a native menu on desktop by default, which can't show color swatches. The
  color menus ask for a DOM menu (`setUseNativeMenu(false)`).
- ExcelJS's browser build feature-tests `document.createElement("script")` in two fallbacks for old
  Internet Explorer. The build guard against `<script>` caught it, but pushed its error onto
  `result.errors`, which esbuild neither prints nor fails on, so the build exited 0 and skipped
  writing `styles.css`. The guard now throws, and the ExcelJS fallbacks test a `<div>` instead.
- ExcelJS moves cells but not merged ranges when rows or columns are inserted or deleted. The grid
  unmerges, splices and merges again where the cells went (`shiftMerge`, T-21).

Known limits, not fixed:

- After turning unbox off and on, background tabs it had open keep Obsidian's placeholder title and
  icon until you click them; they then load normally. Obsidian does this for every plugin's tabs.
- An .ods file written with an empty first row loses that row when read back (SheetJS). Older
  versions had the same behavior.

## 10. 0.7.0: a model that turns, code samples, support links, review findings

Asked for: the 3D preview turns on its own without end; sample files for the languages developers
use most; GitHub, Sponsor and Report a bug at the bottom of the settings; the Obsidian review's
recommendations on vault enumeration and clipboard access answered; the download count on the repo.

- FR-40: A 3D model turns slowly on its own for as long as it's open, and the mouse still turns and
  zooms it. With the system's reduce-motion setting on, it stays still.
- FR-41: `samples/code/` holds one short program in each of JavaScript, TypeScript, Python, Java, C#,
  C, Go, Rust, Kotlin, Swift, PHP, Ruby, Shell and SQL, all embedded in `Samples.md` under Developer
  Files. Go, Ruby and Rust files open in unbox.
- FR-42: A `.ts` file that is text opens as TypeScript code with the Developer label. A `.ts` that
  is an MPEG transport stream still opens as video.
- FR-43: A Support group at the bottom of the settings has GitHub, Sponsor and Report a bug. Each
  opens its page in the browser when clicked. `manifest.json` names the sponsor page as `fundingUrl`.
- FR-44: No code in unbox lists the vault's files. **Insert pages from another PDF** lists the PDFs
  in the open PDF's folder.
- FR-45: The README badge row shows the Obsidian download count from
  `obsidianmd/obsidian-releases`'s `community-plugin-stats.json`, as well as the release and CI.

Assumptions:

- Auto-turn has no setting. Dragging takes over at once, and reduce motion turns it off.
- The PDF picker covers one folder. A PDF elsewhere can be moved next to the open one first.
- The Word editor's Copy, Cut and Paste menu items keep using the clipboard API. Taking it out would
  break the menu, so the README says when it runs instead.
- The settings line counts file types from the format list (220 now) instead of a fixed number,
  which had fallen behind (it said 210).

- FR-46 (owner's choice: keep every feature, trim what's safe): MP3, AAC/M4A, FLAC, Ogg and Opus decode
  through the browser's `decodeAudioData`; the bundled decoders stay for WAV, AIFF, WMA, QOA and CAF and
  for anything the browser refuses. The README tells Sync Standard users how to get unbox on each device.
- FR-47: An audio file in a format Obsidian plays itself shows no "Read as" warning.

Still open: `main.js` is 12.4 MB, over Obsidian Sync Standard's 5 MB file limit. The Word
editor alone is 5.9 MB of code. The owner chose to keep every feature, so the warning stays.

Result (0.7.0): E-34 to E-39 pass on Obsidian 1.15.1, with T-1 to T-24 still passing. Evidence in
`docs/evidence/0.7.0/`.

## 11. 0.8.0: CAD drawings (DXF) to view and edit, STL that shades right

Asked for: an STL preview in three.js, written from scratch if no library draws it; CAD files viewed
and edited with mlightcad, in an editor laid out like unbox's other editors; the CAD editor closed by
default.

Owner's choices (asked before building): DXF only, so unbox stays MIT (mlightcad reads DWG only through
libredwg, which is GPL-3.0); text in unbox's own font with nothing downloaded (mlightcad fetches CAD
fonts from a CDN); and not mlightcad itself, which would take `main.js` from 12.4 MB to about 19 MB,
but a lighter way.

- FR-48: STL, binary or ASCII, shades by its triangles' own normals. Many exporters write every facet
  normal as 0 0 0, which drew a flat gray shape.
- FR-49: A `.dxf` opens as a drawing: lines, polylines with arcs, circles, arcs, ellipses, splines
  (control points or fit points), points, solids, 3D faces, hatches, text, MTEXT, blocks with their
  attributes, and dimensions. Layer and AutoCAD colors, ByLayer and ByBlock, are shown, and a mirrored
  entity is drawn mirrored. Paper-space entities are left out. Types unbox can't draw are counted on
  the info line.
- FR-50: Drag pans, the wheel zooms around the pointer, and double-click or F fits. The info line gives
  the shape count, the drawing's size in its units, and what isn't drawn. Layers can be shown or hidden
  for the view; a layer that is off in the file stays off.
- FR-51: A DXF opens in Preview whatever the default-mode setting says. Edit is one click in the header.
- FR-52: In Edit, the toolbar has the same order as the other editors: Save, undo and redo, the tools
  (Select, Line, Rectangle, Circle, Text), color and layer, Delete, then the status. Select picks a
  shape, drags it to move it (Shift keeps the move straight) and deletes it. Double-click edits text.
  Color and layer apply to the selection and to new shapes.
- FR-53: A save rewrites only what changed. Every other line of the file comes back byte for byte, in
  any code page. New entities follow the file's version: R12 gets plain records and a POLYLINE for a
  rectangle; R2000 and later get a handle from `$HANDSEED`, the model-space owner, and subclass
  markers. Non-ASCII text is written as `\U+XXXX`.
- FR-54: A DWG or binary DXF says why it can't be drawn and how to convert it, then shows the file
  details.

Assumptions:

- Rendering is SVG. It needs no WebGL and no library, keeps strokes 1 px at any zoom, and `main.js`
  grows by 26 KB instead of about 6 MB.
- Solid fills go under the linework, so a hatch never hides what's drawn on it.
- On a dark theme, very dark colors (pure blue) are lightened; on a light theme, very light ones
  (yellow) are darkened, keeping the hue. The file is not changed.
- A picked point is rounded to what one screen pixel covers at the current zoom.
- No snapping, no layer creation, and no editing of dimensions or block contents: they can be deleted,
  not moved.

Result (0.8.0): E-40 to E-46 pass on Obsidian 1.15.1, and T-25 to T-32 pass with the earlier unit
tests. Evidence in `docs/evidence/0.8.0/`.

