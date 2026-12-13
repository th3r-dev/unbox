# Contributing

Issues and pull requests are welcome.

## Report a file that previews badly

Use **Suggest a better preview** in the preview header. It opens an issue with the format already
filled in. Attach a sample file only if you are allowed to share it.

## Change the code

1. Fork the repo and branch from `dev`.
2. Run the checks the release runs:

   ```bash
   npm ci
   npm run lint -- --max-warnings 0
   npm test
   npm run build
   ```

3. Try the change in a vault: copy `main.js`, `manifest.json` and `styles.css` into
   `.obsidian/plugins/unbox/`, then reload Obsidian. `samples/` has a file for each section.
4. Open the pull request against `dev` and say what you changed and how you checked it.

To add a format, see [Adding a format](README.md#adding-a-format).

## Rules the review checks

- No network requests and no code loaded at runtime. The build fails if `main.js` would create a
  `<script>` element.
- Use Obsidian's helpers (`createEl`, `createDiv`) instead of `document.createElement`.
- No `!important` and no `:has` in CSS.
