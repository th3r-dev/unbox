# Test plan: unbox

Unit tests: `npm test` (node --test, `src/*.test.ts`). End to end: a second Obsidian (1.13.7 for 0.1.0, 1.15.1 for 0.3.0)
(`--user-data-dir=<scratch> --remote-debugging-port=9333`) on a scratch vault holding `samples/`,
driven over CDP. Each sample was opened in a tab, and `Samples.md` shows all of them as embeds.

| Test | Requirement | Scenario | Type | Result |
|---|---|---|---|---|
| T-1 | FR-1, FR-3 | 25 sections; `tar.gz`, upper-case and multi-section extensions resolve | unit | pass |
| T-2 | FR-1 | Registration list is single-part and has no duplicates; extension → viewer and language | unit | pass |
| T-3 | FR-2 | Signatures: zip, pdf, HEIF, M4V, WAV, AVI, AIFF, FBX, gzip, PE, ISO; plain text gives no match | unit | pass |
| T-4 | FR-2 | Text check and decoding: UTF-8 Thai, UTF-16 BOM, UTF-8 BOM, binary rejected | unit | pass |
| T-5 | FR-9 | Text found in binaries (ASCII and UTF-16LE), hex dump layout | unit | pass |
| T-6 | FR-4 | Zip list and read, also with data before the archive (CRX); preview image picked; not-a-zip error | unit | pass |
| T-7 | FR-5 | Tar list; gzip unpack | unit | pass |
| T-8 | FR-4 | docx, pptx and odt text: runs joined, entities, tabs and spaces | unit | pass |
| T-9 | FR-4 | xlsx shared strings, gaps, inline strings, booleans; ods repeated cells capped and trimmed | unit | pass |
| T-10 | FR-4 | Reader chosen from the zip contents; slides in number order; unknown zip gives nothing | unit | pass |
| T-11 | FR-8 | CSV quotes, `""`, newlines in cells, CRLF, `;` and tab delimiters | unit | pass |
| T-12 | FR-8 | GPX tracks and waypoints (any attribute order), KML lines and points, OSM nodes | unit | pass |
| T-13 | FR-7 | AIFF → WAV header (44.1 kHz, 16-bit) and byte order; non-AIFF rejected | unit | pass |
| E-1 | FR-1 | 24 samples open in a tab: 23 in the plugin view, `ffc.pdf` in Obsidian's own PDF view | e2e | pass |
| E-2 | FR-1 | `Samples.md` in reading view: every rendered `![[…]]` is a plugin embed, PDF stays native | e2e | pass |
| E-3 | FR-9 | No preview shows a warning; sqlite, nes and iso show text found and hex as designed | e2e | pass |
| E-4 | FR-7 | `sample.aif` plays: readyState 4, 4 s, no media error. `sample.m4v`: readyState 4, 13 s | e2e | pass |
| E-5 | FR-6 | `mushroom.fbx` (888 vertices) and `colored.stl` (6,468 vertices) drawn, looked at in screenshots | e2e | pass |
| E-6 | FR-8 | GPX: 3 tracks, 871 points drawn; HTML in sandbox; Sarabun specimen; CSV and xlsx tables | e2e | pass |
| T-14 | FR-13 | PDF pages: add, duplicate, turn, move, insert, delete, add text; text on a turned page refused; last page can't be deleted | unit | pass |
| T-15 | FR-14 | xlsx, ods and xls round trip keeps sheet names, numbers, booleans, empty cells; cell typing; column letters | unit | pass |
| T-16 | FR-11, FR-12 | rainbow-code tokens from SQL; markup to ranges; indent unit and levels; bracket depth; line separator choice | unit | pass |
| E-7 | FR-11 | `query.sql` and `config.json`: syntax tokens, rainbow indent and brackets, line numbers, count "10 lines · 249 characters"; light and dark theme | e2e | pass |
| E-8 | FR-12 | SQL edit saves on its own ("Saved"), file on disk changed; `ffc.html` with mixed CR and LF saved byte for byte after an edit | e2e | pass |
| E-9 | FR-13 | `.pdf` opens in the plugin; add, duplicate, turn, move up, delete and undo through the toolbar, page count 2, 3, 3, 2, 3; text placed by click; setting off gives `.pdf` back to Obsidian and on takes it again | e2e | pass |
| E-10 | FR-14 | `ffc.xlsx`: edit a cell, add a row, Save; status "Saved" | e2e | pass |
| E-11 | FR-15 | `ffc.docx`: viewing mode, then typed with real key input, Save; the saved file's XML has the new text | e2e | pass |
| E-12 | FR-16 | Edit image: square crop saved as a copy (536 × 536) and over the file; dialog closes, no console errors | e2e | pass |
| E-13 | FR-17 | `sample.aif` waveform: 2 channels, 44.1 kHz, plays to 0:01 and pauses | e2e | pass |
| E-14 | FR-12 | `Samples.md`: 22 plugin embeds, none with a warning or an Edit switch, page not frozen | e2e | pass |
| T-19 | FR-27, FR-29 | Save tracker: autosave fires once after the delay, coalesces changes; off waits for save(); a failed write keeps it dirty; close saves when on, reports dropped when off | unit || pass |
| T-20 | FR-30, FR-31 | Range from two corners in any order; move and extend clamp at the edges; range reference `B2:C4`; TSV out with tabs, newlines and quotes; TSV in with quoted cells and CRLF | unit || pass |
| T-21 | FR-32, FR-33 | .xlsx grid: read values, formula result, fill and font colors; set values and formats on a range; insert/delete rows and columns; save and read back keeps formula, column width, merge and untouched styles | unit || pass |
| T-22 | FR-34 | Grid undo/redo: snapshots restore values and styles; history capped at 50; a new edit clears redo | unit || pass |
| T-23 | FR-33 | Values grid (xls, ods, xlsm): edits, row/column ops and paste round-trip as before; formatting reports unsupported | unit || pass |
| T-24 | FR-34 | Selection sum and count over numbers only | unit || pass |
| E-20 | FR-24 | `query.sql`, `ffc.csv`, `ffc.xlsx`, `ffc.docx` open in Edit; setting "Open files in: Preview" opens them in Preview with no reload | e2e || pass |
| E-21 | FR-25 | Header is one row (name in embeds only, kind · size, switch, info button); the info button lists content type, About, Suggest; under 360px the size hides; a .txt holding a PNG says "Read as PNG image", and of the 25 samples no other file does | e2e || pass |
| E-22 | FR-26 | Disable and enable the plugin with `Samples.md` open: embeds come back without reopening the note; palette change recolors an open embed | e2e || pass |
| E-23 | FR-26 | "Open PDF files here" off then on with `ffc.pdf` open: the tab switches viewer each time | e2e || pass |
| E-24 | FR-28 | Cmd/Ctrl+S saves the text, sheet and Word editors with Autosave off; "Save file" command does the same | e2e || pass |
| E-25 | FR-29, FR-27 | Autosave on: sheet edit saves within 1 s; Word edit within 1.5 s; closing a sheet tab mid-edit saves it | e2e || pass |
| E-26 | FR-30, FR-31 | Drag B2:C3, Delete clears it; copy and paste into E5 grows the sheet; Shift+arrows extend; row and column headers select | e2e || pass |
| E-27 | FR-32, FR-33 | Fill and text color, bold on a range in `ffc.xlsx`; saved, reopened, still colored; values grid shows the buttons disabled | e2e || pass |
| E-28 | FR-34 | Undo/redo restores a cleared range; the reference and sum show | e2e || pass |
| E-29 | FR-35, FR-36 | Theme Light, Dark, Follow in both Obsidian themes: grid, text and Word chrome follow; Word toolbar buttons have no Obsidian fill | e2e || pass |
| E-30 | FR-37 | Text, sheet, PDF and Word toolbars side by side: same bar, group order and status place | e2e || pass |
| E-31 | FR-38 | "Edit in embeds" off: no switch in `Samples.md`; on: switch shows, a CSV embed edit saves | e2e || pass |
| E-32 | FR-39 | Fill color opens 14 named swatches with the current one ringed and focused; Red fills the cell and the bar; None removes the fill; Escape and a click outside close it | e2e || pass |
| E-33 | FR-39 | T-21 extension: an empty color or fill removes it and keeps the cell's other formatting; palette colors get distinct names | unit || pass |
| E-34 | FR-40 | `mushroom.fbx`: two canvas frames 1 s apart differ with nothing touched; with `prefers-reduced-motion: reduce` emulated, two frames are the same | e2e || pass |
| E-35 | FR-41, FR-42 | `hello.ts`, `.rs`, `.go`, `.rb`, `.java`, `.py` open in the code editor with syntax colors, none as video; `hello.ts` and `hello.rs` say Developer; `sample.m4v` and an MPEG-TS `clip.ts` still open as Video | e2e || pass |
| E-36 | FR-43 | Settings: Support group last; GitHub, Sponsor and Report a bug open the repo, the Sponsors page and a new issue, in that order; the top line says "Preview 220 file types" | e2e || pass |
| E-37 | FR-44 | `ffc.pdf` → Insert pages from another PDF lists `second.pdf` from the same folder and not `code/elsewhere.pdf` | e2e || pass |
| E-38 | FR-46 | Open audio files here on: a 2 s stereo tone as MP3, M4A, FLAC, OGG, Opus, WAV, AIFF and WMA, plus `sample.aif` as MP3: each draws a waveform and plays (0:00 → 0:01). AIFF and WMA, on the bundled decoders, show 44.1 kHz | e2e || pass |
| E-39 | FR-47 | None of the audio files in E-38 says "Read as …"; a PNG saved as `mislabeled.txt` still says "Read as PNG image" | e2e || pass |
| T-2 | FR-41, FR-42 | (extended) `rs`, `go` and `rb` register; mp3, wav, flac, ogg, m4a and opus are media; `langOf("rs")` is rust and `langOf("ts")` typescript | unit || pass |
| M-1 | — | Mobile app | — | NOT ASSESSED (desktop only so far) |

0.6.0 ran on Obsidian 1.15.1 (a second instance on a scratch copy of `samples/`, CDP port 9333), with
real mouse and keyboard input through Playwright for E-24, E-26 and E-27.

0.7.0 ran the same way, with E-34 to E-39 driven from Playwright scripts; screenshots in
`docs/evidence/0.7.0/`. The 10 samples with a toolchain on the test Mac (JavaScript, TypeScript,
Python, Java, C, Rust, Ruby, Swift, Shell, SQL) were also run, and each printed `the: 3` first.

Evidence: `docs/evidence/0.1.0/` (`view-*` is one per sample in a tab, `embed-*` is `Samples.md`) and
`docs/evidence/0.3.0/` (one per editor).
