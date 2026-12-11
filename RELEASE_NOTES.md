First version: a preview for the common file formats.

- **Open or embed.** Files Obsidian can't show open in a tab, and `![[file.ext]]` embeds them in a note. Formats Obsidian already shows stay with Obsidian.
- **Says what the file is.** Each preview starts with the format's section on fileinfo.com, the size and what the bytes look like, with a link to the format's page and one to suggest a better preview.
- **Viewers.** Text and code with highlighting; CSV and spreadsheets as tables; Word, PowerPoint and OpenDocument text; files inside zip, tar and gz; 3D models (OBJ, STL, FBX, DAE, 3DS, PLY) you can turn; TIFF and TGA images; AIFF and M4V playback; fonts as a specimen; GPX, KML and OSM on a map; HTML in a sandbox.
- **Anything else** shows the text found inside and the first bytes in hex, so you can still tell what it is.
- **Samples.** One file per fileinfo section in `samples/`, with `Samples.md` to try them all. The 3D sample was made in Blender.

Tested on desktop. Not yet tested on mobile.
