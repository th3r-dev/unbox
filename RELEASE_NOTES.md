## 0.5.1

Fixes from the Obsidian community review. Nothing changes in how unbox looks or works.

- **No script elements.** The bundled React could add `<script>` tags to load code at runtime. unbox
  never used that, and the build now removes it. The build also fails if `main.js` would ever create a
  `<script>` element again.
- **Simpler CSS.** The toolbar dividers no longer use `:has`, and hiding live previews on Share Note
  pages no longer needs `!important`.
- **Obsidian helpers.** Still images for videos and fonts are drawn on canvases made with Obsidian's
  `createEl`.
