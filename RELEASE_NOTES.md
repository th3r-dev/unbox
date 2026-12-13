## 0.5.0

unbox embeds now work in notes shared with Share Note, including on a self-hosted Share Note server.

- **Shared pages keep the layout.** Each embed's header and preview stay together in their box, with
  the palette colors and the same height limit as in Obsidian.
- **Drawn previews become pictures.** 3D models, TGA and TIFF images, audio waveforms, video, fonts
  and icons can't run on a shared page, so unbox leaves a still image of each one, which Share Note
  uploads. In Obsidian nothing changes.
- **No more refused uploads or folder paths.** Video and icon embeds used to give "415 Unsupported
  media type" and put the file's full folder path from your computer into the shared page. They now
  load from memory, so nothing is refused and no path is published.
- **Thumbnails in Office files** (the picture of a .docx) now show on shared pages.
- **Compatibility test.** `npm run test:share-note` shares a note to a Share Note server and checks
  the result; `test/share-note/README.md` says how to run it.

Known limits: audio and video still only play in Obsidian; a shared page shows a picture and says so.
