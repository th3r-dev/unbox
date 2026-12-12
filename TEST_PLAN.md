# Test plan: bucket-sort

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
| M-1 | — | Mobile app | — | NOT ASSESSED (desktop only so far) |

Evidence: `docs/evidence/0.1.0/` (`view-*` is one per sample in a tab, `embed-*` is `Samples.md`) and
`docs/evidence/0.3.0/` (one per editor).
