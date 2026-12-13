<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/th3r-dev/unbox/HEAD/docs/assets/logo-dark.svg">
    <img src="https://raw.githubusercontent.com/th3r-dev/unbox/HEAD/docs/assets/logo-light.svg" alt="unbox" width="200" height="64">
  </picture>
</h1>

<p align="center">
  <a href="https://obsidian.md/plugins?id=unbox"><img alt="obsidian downloads" src="https://img.shields.io/badge/dynamic/json?logo=obsidian&logoColor=white&color=483699&label=downloads&query=%24%5B%22unbox%22%5D.downloads&url=https%3A%2F%2Fraw.githubusercontent.com%2Fobsidianmd%2Fobsidian-releases%2Fmaster%2Fcommunity-plugin-stats.json"></a>
  <a href="https://github.com/th3r-dev/unbox/releases/latest"><img alt="release" src="https://img.shields.io/github/v/release/th3r-dev/unbox?sort=semver&label=release&color=8B6CEF"></a>
  <a href="https://github.com/th3r-dev/unbox/actions/workflows/ci.yml"><img alt="ci" src="https://img.shields.io/github/actions/workflow/status/th3r-dev/unbox/ci.yml?branch=dev&event=push&label=ci"></a>
  <img alt="obsidian" src="https://img.shields.io/badge/obsidian-%E2%89%A51.15-483699?logo=obsidian&logoColor=white">
  <a href="LICENSE"><img alt="license" src="https://img.shields.io/badge/license-MIT-6AB0AF"></a>
</p>

<p align="center"><a href="https://th3r-dev.github.io/unbox/">Website</a> · <a href="https://github.com/th3r-dev/unbox/releases/latest">Latest release</a></p>

<p align="center"><img src="https://raw.githubusercontent.com/th3r-dev/unbox/HEAD/docs/assets/social-preview.png" alt="unbox previews a SQL file with rainbow syntax, a 3D model and an audio waveform inside Obsidian" width="720"></p>

Preview the common file formats in Obsidian, and edit text, PDF, spreadsheets and Word documents.
Open a file from the file list, or embed it in a note:

```markdown
![[report.docx]]
![[model.fbx]]
![[track.gpx]]
```

Each preview starts with one header row: the file name (in embeds; a tab shows it in its title), its kind (its section in
[fileinfo.com's common file types](https://fileinfo.com/filetypes/common)) and size, and the
Preview / Edit switch. When the bytes say something else than the name, the row says so ("Read as
PNG image"). The **info** button has what the bytes look like and two links: **About .ext** opens the
format's fileinfo page, and **Suggest a better preview** opens a GitHub issue with the format
already filled in. The issue never includes the file itself.

## What you see

The plugin reads the first bytes before it trusts the extension, so a `.bin` that is really a ZIP
still opens as a ZIP.

| The file is | You get |
|---|---|
| Text, code, settings, logs, PEM keys, subtitles | A code view with rainbow indents, rainbow brackets, syntax colors, line numbers and a line count. **Edit** to change it |
| CSV / TSV | A table. **Edit** shows the raw text |
| HTML | The page in a sandbox (no scripts, no network). **Edit** shows the source |
| PDF | Every page. Add, insert, duplicate, turn, move and delete pages, and add text |
| Word (.docx) | A Word editor. **Edit** and it saves on its own |
| Excel, OpenDocument spreadsheet (xlsx, xlsm, xls, ods) | A grid with sheet tabs. Select ranges, copy and paste, **edit** cells, rows, columns and sheets; in .xlsx, bold, italic, text and fill color |
| PowerPoint, OpenDocument text | The document's text, its thumbnail if it has one, and the file list |
| ZIP-based files (zip, apk, jar, xpi, crx, ipa, sketch, pages, key, numbers, pkpass…) | Preview image if there is one, then the files inside |
| tar, tar.gz, gz | The files inside, or the unpacked text |
| OBJ, STL, FBX, DAE, 3DS, PLY | A 3D view you can turn and zoom |
| DXF (CAD drawings) | The drawing with its layers, colors, blocks, hatches and text. Pan, zoom and hide layers. **Edit** to draw, move, recolor and delete |
| TIFF, TGA | The image |
| ICO, CUR, HEIC | The image, when the app can draw it |
| AIFF, WMA and other audio | A waveform you can play and click to seek |
| M4V, AVI, WMV, FLV, MPG, TS… | Plays when the app's player can |
| TTF, OTF, WOFF, WOFF2 | A type specimen |
| GPX, KML, OSM | The tracks and points drawn on a map, plus the source |
| PDF-based files (for example Illustrator `.ai`) | Page 1 |
| Anything else | The text found inside and the first 256 bytes in hex |

Formats Obsidian already opens (Markdown, PNG, JPG, GIF, SVG, MP3, MP4 and the others) stay with
Obsidian, except PDF, which opens in the plugin's editor. Files over 64 MB aren't read; audio and video
still stream.

## Editing

A file that can be edited opens in **Edit**, with a **Preview / Edit** switch in its header. Embeds
are read-only unless you turn on **Edit in embeds** in the settings.

Changes save on their own a moment after you stop, and when you close the file. With **Autosave**
off, save with **Ctrl/Cmd+S**, the **Save file** command or the Save button; closing then drops what
you didn't save, and says so.

- **Text, code, CSV, HTML**: line endings stay as they were. Files over 200,000 characters and
  UTF-16 files open read-only.
- **PDF** saves after every page change. Undo goes back one change at a time. To add text, press
  Add text, click where it goes on the selected page and type it. Rewriting a PDF drops any digital
  signature.
- **Spreadsheets** work like Sheets or Excel: click and drag, Shift+click or Shift+arrows to select;
  click a row number, a column letter or the corner for a whole row, column or sheet; type, Enter,
  F2 or double-click to edit; Delete clears; Ctrl/Cmd+C, X and V copy, cut and paste (one value
  pasted over a range fills it); Ctrl/Cmd+Z and Shift+Ctrl/Cmd+Z undo and redo. The bar above the
  grid shows the selected range and its sum. In .xlsx: bold, italic, text color and fill color (from a swatch picker), and clear
  formatting, and the file keeps its formatting, formulas, column widths and merged cells. Formulas
  aren't computed here: a formula you type shows until a spreadsheet app opens the file. .xlsm, .xls
  and .ods save cell values only.
- **Word**: the Word editor's own toolbar, with the save status and Save next to it.
- **DXF drawings** open in Preview; pick **Edit** to change one. Select (V), Line (L), Rectangle (R),
  Circle (C) and Text (T) are in the toolbar, with a color (from AutoCAD's colors, or ByLayer) and the
  layer new shapes go on. Click a shape to select it, drag to move it, Delete to remove it,
  double-click text to change it, Shift keeps a line or move straight, Esc stops. Only what you change
  is rewritten: everything else in the file stays byte for byte. DWG is a closed format, so unbox
  asks you to save it as DXF first.
- **Images** (png, jpg, webp): run **Edit image** from the command palette or the file menu to crop,
  turn, flip or zoom, then save over the file or as a copy.

Two commands make new files: **Create a new PDF** and **Create a new spreadsheet**.

## Screenshots

| | |
|---|---|
| ![SQL with rainbow indents and syntax colors](https://raw.githubusercontent.com/th3r-dev/unbox/HEAD/docs/evidence/0.3.0/01-sql-preview.png) | ![A 3D model you can turn](https://raw.githubusercontent.com/th3r-dev/unbox/HEAD/docs/evidence/0.1.0/view-05-mushroom-fbx.png) |
| ![PDF page editor](https://raw.githubusercontent.com/th3r-dev/unbox/HEAD/docs/evidence/0.3.1/02-pdf-text-toggle.png) | ![Spreadsheet editor with Save and the Unsaved chip](https://raw.githubusercontent.com/th3r-dev/unbox/HEAD/docs/evidence/0.3.1/03-sheet-unsaved.png) |
| ![Audio waveform player](https://raw.githubusercontent.com/th3r-dev/unbox/HEAD/docs/evidence/0.3.0/11-audio.png) | ![Settings page with the unbox logo](https://raw.githubusercontent.com/th3r-dev/unbox/HEAD/docs/evidence/0.4.0/01-settings-logo.png) |

Inside Obsidian, the unbox mark is the tab icon for every file it opens and heads its settings page.

## Settings

- Editing: open files in Edit or Preview (Edit by default), Autosave (on), Edit in embeds (off),
  Editor theme (Follow Obsidian, Light or Dark; the Word editor follows it too).
- Text: line numbers and line count, rainbow indent, rainbow brackets, syntax colors, wrap long lines.
- Colors: three pastel palettes made from [Color Hunt](https://colorhunt.co/palettes/pastel)
  palettes (Pastel rainbow, Sea and sand, Berry). Each links back to its Color Hunt sources.
- Viewers: open PDF files here (on by default; off gives PDFs back to Obsidian), open audio files
  here (off by default; on adds the waveform player for mp3, wav, flac, ogg, m4a and opus).

## Adding a format

Everything comes from one table in `src/formats.ts`: the sections, the extensions in each, and which
viewer an extension uses. Content checks are in `src/sniff.ts`. To add a format, add its extension
to the table and, if it needs one, a viewer in `RENDERERS` in `src/render.ts`.

## Samples

`samples/` has one file per section and `samples/Samples.md`, which embeds every one of them. Copy
the folder into a vault to try it. Sources and licenses are in [`samples/README.md`](samples/README.md).

## Development

```bash
npm ci
npm test        # unit tests (node --test)
npm run lint    # the same rules as the Obsidian community review
npm run build   # main.js
```

Releases: write `RELEASE_NOTES.md` on `dev`, then run Actions → "start release". It bumps the
version and opens the `dev` → `main` pull request, and merging that PR publishes the release.

## Notes

- Embeds use Obsidian's internal `embedRegistry`, which isn't part of the public API. It is the same
  hook Obsidian's own image and PDF embeds use.
- `main.js` is about 12.4 MB. The Word editor is 5.9 MB of it, SheetJS 1.3 MB and ExcelJS 1 MB. Obsidian loads a
  plugin from one file, so the editors are in it, but each only runs the first time it is used.
  MP3, AAC, FLAC, Ogg and Opus are decoded by the browser, so only the decoders for WAV, AIFF, WMA,
  QOA and CAF are bundled.
- **Obsidian Sync.** Sync Standard skips files over 5 MB, so it doesn't sync unbox's `main.js`
  between devices. Install unbox on each device from Community plugins, or use Sync Plus, which
  takes files up to 200 MB.
- The Word editor is [docx-editor](https://github.com/eigenpal/docx-editor) (Apache-2.0). It uses
  the fonts installed on the computer and fetches none.
- Spreadsheets use [ExcelJS](https://github.com/exceljs/exceljs) for .xlsx and
  [node-xlsx](https://github.com/mgcrea/node-xlsx) for the others, PDFs
  [pdf-lib](https://pdf-lib.js.org), images [Uppy's image editor](https://uppy.io/docs/image-editor/),
  audio [audiojs](https://github.com/audiojs/audio)'s decoder and syntax colors
  [rainbow-code](https://www.npmjs.com/package/rainbow-code).

## Privacy and permissions

The Obsidian review lists what a plugin's code can reach. This is what unbox does with each.

- **Network.** unbox sends nothing and loads nothing from the internet. The `fetch` calls in
  `main.js` belong to the libraries: three.js and the WebAssembly decoders use them to read data
  already in memory. Textures that a 3D model points to by URL or path are replaced with a blank
  image, so a model in your vault can't make a request. **About .ext**, **Suggest a better
  preview** and the palette links in Settings are plain links that open in your browser when you
  click them.
- **Vault file list.** unbox never lists the files in your vault. **Insert pages from another PDF**
  shows the PDFs in the same folder as the open one, read from that folder alone.
- **Clipboard.** The spreadsheet copies, cuts and pastes through the copy and paste events of the
  keys you press, without reading the clipboard on its own. The Word editor's **Copy**, **Cut** and
  **Paste** menu items read or write the clipboard when you click them. Nothing else touches it.
- **WebAssembly and base64.** The text shaper used by the Word editor (HarfBuzz) and the bundled
  audio decoders (WMA among them) are WebAssembly, bundled into `main.js` as base64. They
  are part of the npm packages listed in `package-lock.json`. None is downloaded at runtime.
- **Vault writes.** unbox writes a file only when you edit it, save it, or run one of the commands
  that create a PDF, a spreadsheet or an edited image.

## License

[MIT](LICENSE). The sample files in `samples/` keep their own licenses, listed in [`samples/README.md`](samples/README.md).
