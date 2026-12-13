## 0.7.0

- **3D models turn on their own.** A model turns slowly for as long as it's open, so you see every
  side without touching it. Drag to turn it yourself and scroll to zoom, as before. If your system
  is set to reduce motion, it stays still.
- **TypeScript opens as code.** A `.ts` file used to open in the video player, because `.ts` is
  also the MPEG transport stream video format. A `.ts` that holds text now opens in the code
  editor with TypeScript colors. A real `.ts` video still plays as video.
- **Go, Rust and Ruby.** `.go`, `.rs` and `.rb` files open in unbox with syntax colors.
- **Code samples.** `samples/code/` has a short program in each of JavaScript, TypeScript,
  Python, Java, C#, C, Go, Rust, Kotlin, Swift, PHP, Ruby, Shell and SQL. Each counts the words in
  a sentence, so they're easy to compare.
- **Support links in settings.** The bottom of the unbox settings has **GitHub**, **Sponsor** and
  **Report a bug**. The plugin's entry in Obsidian also links to the sponsor page now.
- **Insert pages from another PDF** lists the PDFs in the same folder as the open one. unbox no
  longer reads the list of files in your vault.
- **A smaller main.js.** MP3, AAC/M4A, FLAC, Ogg and Opus are now decoded by Obsidian's own
  audio engine, which takes 1.1 MB out of `main.js` (13.5 MB to 12.4 MB). For these formats the
  player shows the channel count without the sample rate, because the browser resamples on decoding.
- **No false warning on MP3.** With **Open audio files here** on, an MP3, WAV, FLAC, OGG, M4A or
  Opus file showed "Read as MP3 audio" (or similar) beside its own name. Only files whose content
  doesn't match their name get that warning now.
- The settings line counts the file types unbox opens (220, Opus included) instead of showing a fixed number.
- **Obsidian Sync.** `main.js` is still over the 5 MB that Sync Standard syncs. The README says how
  to get unbox on every device.

### Evidence

Tested on Obsidian 1.15.1 against `samples/`. E-34 to E-39 in
[TEST_PLAN.md](https://github.com/th3r-dev/unbox/blob/HEAD/TEST_PLAN.md) pass in Obsidian, along with
the 25 unit tests. Lint has zero warnings, and `npm audit` finds 0 vulnerabilities.

| | |
|---|---|
| ![A 3D mushroom model, first frame](https://raw.githubusercontent.com/th3r-dev/unbox/HEAD/docs/evidence/0.7.0/01-model-spins-a.png) | ![The same model a moment later, turned](https://raw.githubusercontent.com/th3r-dev/unbox/HEAD/docs/evidence/0.7.0/02-model-spins-b.png) |
| ![hello.ts open as TypeScript code with the Developer label](https://raw.githubusercontent.com/th3r-dev/unbox/HEAD/docs/evidence/0.7.0/03-typescript-as-code.png) | ![hello.rs open as Rust code](https://raw.githubusercontent.com/th3r-dev/unbox/HEAD/docs/evidence/0.7.0/04-rust-as-code.png) |
| ![The Support group at the bottom of the settings](https://raw.githubusercontent.com/th3r-dev/unbox/HEAD/docs/evidence/0.7.0/05-settings-support.png) | ![The PDF picker listing only the PDF in the same folder](https://raw.githubusercontent.com/th3r-dev/unbox/HEAD/docs/evidence/0.7.0/06-pdf-picker-this-folder.png) |
| ![The Developer Files section of Samples.md with the code embeds](https://raw.githubusercontent.com/th3r-dev/unbox/HEAD/docs/evidence/0.7.0/07-samples-developer-section.png) | ![An MP3 decoded by the browser, drawn as a waveform](https://raw.githubusercontent.com/th3r-dev/unbox/HEAD/docs/evidence/0.7.0/08-audio-mp3-native-decode.png) |
