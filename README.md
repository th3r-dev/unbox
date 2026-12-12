# bucket-sort

Preview the common file formats in Obsidian. Open a file from the file list, or embed it in a note:

```markdown
![[report.docx]]
![[model.fbx]]
![[track.gpx]]
```

Each preview starts with a header that says what the file is: its section in
[fileinfo.com's common file types](https://fileinfo.com/filetypes/common), its size, and what the
bytes look like ("Looks like: ZIP container"). That tells you when a name doesn't match the content.
Two links follow: **About .ext** opens the format's fileinfo page, and **Suggest a better preview**
opens a GitHub issue with the format already filled in. The issue never includes the file itself.

## What you see

The plugin reads the first bytes before it trusts the extension, so a `.bin` that is really a ZIP
still opens as a ZIP.

| The file is | You get |
|---|---|
| Text, code, settings, logs, PEM keys, subtitles | Highlighted text (Obsidian's own code blocks) |
| CSV / TSV | A table |
| HTML | The page in a sandbox (no scripts, no network), plus the source |
| Word, PowerPoint, OpenDocument text | The document's text, its thumbnail if it has one, and the file list |
| Excel, OpenDocument spreadsheet | The first sheet as a table |
| ZIP-based files (zip, apk, jar, xpi, crx, ipa, sketch, pages, key, numbers, pkpass…) | Preview image if there is one, then the files inside |
| tar, tar.gz, gz | The files inside, or the unpacked text |
| OBJ, STL, FBX, DAE, 3DS, PLY | A 3D view you can turn and zoom |
| TIFF, TGA | The image |
| ICO, CUR, HEIC | The image, when the app can draw it |
| AIFF | Plays (converted to WAV first) |
| M4V, AVI, WMV, FLV, MPG, TS… | Plays when the app's player can |
| TTF, OTF, WOFF, WOFF2 | A type specimen |
| GPX, KML, OSM | The tracks and points drawn on a map, plus the source |
| PDF-based files (for example Illustrator `.ai`) | Page 1 |
| Anything else | The text found inside and the first 256 bytes in hex |

Formats Obsidian already opens (Markdown, PDF, PNG, JPG, GIF, SVG, MP3, MP4 and the others) stay with
Obsidian. Files over 64 MB aren't read; audio and video still stream.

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
- The 3D viewer uses three.js, and that makes most of the 800 KB in `main.js`.
