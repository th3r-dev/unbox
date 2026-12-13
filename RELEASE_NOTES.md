## 0.6.0

- **Files open ready to edit.** Text, CSV, HTML, spreadsheets and Word documents start in Edit. A
  new setting, **Open files in**, sets Preview instead.
- **Saving.** Changes save on their own a moment after you stop, and when you close the file.
  **Ctrl/Cmd+S** and a new **Save file** command save at once. Turn **Autosave** off to save only
  when you ask.
- **Spreadsheets work like Sheets and Excel.** Drag, Shift+click or Shift+arrows to select a range;
  click a row number, column letter or the corner to select a whole row, column or sheet. Delete
  clears a range; copy, cut and paste work on ranges; undo and redo go back 50 steps. The bar above
  the grid shows the selected range and its sum.
- **Colors and formatting in .xlsx.** Bold, italic, text color, fill color and clear formatting
  (Ctrl/Cmd+B and I too). .xlsx files now keep their formatting, formulas, column widths and merged
  cells when you save.
- **Editor theme.** Follow Obsidian, Light or Dark, for every editor and the Word editor.
- **Word editor buttons.** Obsidian's button style no longer paints the Word editor's toolbar buttons
  dark.
- **One toolbar layout.** The spreadsheet, PDF and Word toolbars share one layout: undo first,
  then editing, then delete, with the save status and Save at the end.
- **Edit in embeds.** A new setting (off by default) lets you edit files embedded with `![[file]]`.
- **Settings apply at once.** Changing a setting updates open tabs and embeds. Turning unbox on
  shows embeds in notes that are already open, and the PDF and audio settings switch open tabs to
  the right viewer, with no Obsidian restart.
- **A quieter header.** One row: kind and size (and the name, in embeds), then Preview / Edit and an info menu with
  About and Suggest a better preview. A warning shows only when a file's content doesn't match its
  name. The audio player no longer names the library it uses.
- **Color swatches.** Text and fill color open a picker of swatches (basic colors, your palette,
  Custom and None) instead of a list of color names.

### Evidence

Tested on Obsidian 1.15.1 against `samples/`, with real mouse and keyboard input where it matters.
Every case in [TEST_PLAN.md](https://github.com/th3r-dev/unbox/blob/HEAD/TEST_PLAN.md) passes:
E-20 to E-33 in Obsidian, T-19 to T-24 and E-33 as unit tests (25 of 25). Lint has zero warnings,
and `npm audit` finds 0 vulnerabilities.

| | |
|---|---|
| ![A range selected in a spreadsheet with the fill color menu open](https://raw.githubusercontent.com/th3r-dev/unbox/HEAD/docs/evidence/0.6.0/01-sheet-range-fill-menu.png) | ![The Word editor in the dark editor theme](https://raw.githubusercontent.com/th3r-dev/unbox/HEAD/docs/evidence/0.6.0/02-word-dark-theme.png) |
| ![An HTML file opening in Edit](https://raw.githubusercontent.com/th3r-dev/unbox/HEAD/docs/evidence/0.6.0/03-html-opens-in-edit.png) | ![The one-row header: kind and size, Preview / Edit, info button](https://raw.githubusercontent.com/th3r-dev/unbox/HEAD/docs/evidence/0.6.0/04-header-one-row.png) |
| ![The fill color swatches with Custom and None](https://raw.githubusercontent.com/th3r-dev/unbox/HEAD/docs/evidence/0.6.0/05-color-swatches.png) | |
