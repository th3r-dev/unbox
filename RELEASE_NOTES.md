## 0.8.0

- **CAD drawings (DXF).** A `.dxf` file opens as the drawing itself: lines, polylines with arcs,
  circles, ellipses, splines, hatches, text and MTEXT, blocks with their attributes, and dimensions,
  in the drawing's layer and AutoCAD colors. Drag to pan, scroll to zoom, double-click (or F) to fit.
  **Layers** under the drawing shows or hides each layer while you look. The info line gives the
  size in the drawing's units and names anything unbox doesn't draw yet.
- **Edit a DXF.** Drawings open in Preview. Pick **Edit** to get a toolbar laid out like the other
  editors: Save, undo and redo, then Select (V), Line (L), Rectangle (R), Circle (C) and Text (T), a
  color, the layer, and Delete. Drag a shape to move it (Shift keeps it straight), press Delete to
  remove it, double-click text to change it. Saving rewrites only what you changed, and every other
  line of the file stays exactly as it was. ezdxf audits the saved file with no errors.
- **DWG** is AutoCAD's closed format, so unbox says how to save it as DXF instead of showing bytes.
- **STL shading.** Many STL exporters write every triangle's normal as 0 0 0, which drew the model
  as a flat gray shape. unbox now works the normals out from the triangles, for binary and ASCII STL.
- **Readable colors in both themes.** In a drawing, pure blue is lightened on a dark theme and
  yellow is darkened on a light one. Only the view changes, never the file.
- **Small.** The drawing view is about 26 KB of code with no new library, and nothing is downloaded:
  text uses Obsidian's interface font.
- `samples/floor-plan.dxf` is a small R2010 floor plan with layers, blocks, a hatch, a spline, MTEXT
  and a dimension, and `Samples.md` embeds it.

### Evidence

Tested on Obsidian 1.15.1 against `samples/`. E-40 to E-46 in
[TEST_PLAN.md](https://github.com/th3r-dev/unbox/blob/HEAD/TEST_PLAN.md) pass in Obsidian, along with
unit tests T-25 to T-32 and every earlier one: lint 0 warnings, unit tests 35/35, share-note self-test
7/7, build OK, `npm audit` 0 vulnerabilities. A drawing saved after six edits passes ezdxf's audit with
0 errors and 0 fixes, and a diff against the original shows only `$HANDSEED` and the new entities.

SonarCloud: the first run on #47 found 42 issues, mostly functions over its complexity limit. After the
split, the quality gate passes with 0 open issues, A ratings and 0% duplication, and every check above
was run again with the same results.

| | |
|---|---|
| ![A floor plan DXF opened in Preview, with the info line and Layers](https://raw.githubusercontent.com/th3r-dev/unbox/HEAD/docs/evidence/0.8.0/01-dxf-preview.png) | ![The same plan with the FURNITURE layer hidden: 12 shapes](https://raw.githubusercontent.com/th3r-dev/unbox/HEAD/docs/evidence/0.8.0/02-dxf-layer-hidden.png) |
| ![Edit mode: a new line selected, made red and moved to the DOORS layer](https://raw.githubusercontent.com/th3r-dev/unbox/HEAD/docs/evidence/0.8.0/03-dxf-edit-selected.png) | ![The Circle tool showing a dashed preview before the second click](https://raw.githubusercontent.com/th3r-dev/unbox/HEAD/docs/evidence/0.8.0/04-dxf-drawing-circle.png) |
| ![After adding a rectangle, a circle and Thai text, then delete, undo and redo](https://raw.githubusercontent.com/th3r-dev/unbox/HEAD/docs/evidence/0.8.0/05-dxf-edited.png) | ![The drawing embedded in Samples.md, without a toolbar](https://raw.githubusercontent.com/th3r-dev/unbox/HEAD/docs/evidence/0.8.0/06-dxf-embed.png) |
| ![Dark theme: color 7 drawn white, blue lightened](https://raw.githubusercontent.com/th3r-dev/unbox/HEAD/docs/evidence/0.8.0/07-dxf-dark.png) | ![An ASCII STL with 0 0 0 normals now shaded by its faces](https://raw.githubusercontent.com/th3r-dev/unbox/HEAD/docs/evidence/0.8.0/08-stl-ascii-normals.png) |
