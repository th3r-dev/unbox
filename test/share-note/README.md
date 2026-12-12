# Share Note compatibility test

Shares a note with unbox embeds through [Share Note](https://github.com/alangrainger/share-note) to a
self-hosted [Share Note server](https://github.com/note-sx/server), then checks the result. Node's
standard library only.

It fails when:

- the share doesn't finish, or Share Note logs an error;
- any upload gets a status of 400 or more (for example 415 Unsupported media type);
- the shared page contains an `app://` vault path;
- a drawn embed (3D model, TGA/TIFF image, font, icon) has no uploaded still image;
- the shared HTML is over 1 MB (the server refuses notes over its upload limit, 5 MB by default).

The page checks run on short links. Encrypted links are checked for the share and the uploads; their
page is encrypted in the browser, so look at it there.

## Run it

1. Start a server. Use `127.0.0.1` and a free port: on a machine where something else holds
   `localhost:3000`, `localhost` can reach that other program instead.

   ```bash
   podman run -d --name sharenote-test -p 127.0.0.1:3100:3000 \
     -e BASE_WEB_URL=http://127.0.0.1:3100 -e HASH_SALT=$(openssl rand -hex 16) \
     -e MAXIMUM_UPLOAD_SIZE_MB=5 ghcr.io/note-sx/server:latest
   ```

2. In a test vault (not your own), install unbox and Share Note, copy `samples/` into it, and set
   Share Note's `uid` and `apiKey` in `.obsidian/plugins/share-note/data.json`. A key comes from
   `http://127.0.0.1:3100/v1/account/get-key?id=<uid>`.
3. Start Obsidian on that vault with `--remote-debugging-port=9333`, and with its own
   `--user-data-dir` so your normal Obsidian is untouched.
4. Run the test:

   ```bash
   npm run test:share-note -- --note Samples.md --mode both
   ```

The test points Share Note at its own logging proxy for the run and puts the settings back after.
`node test/share-note/compat.mjs --selftest` checks the page rules without a server; `npm test`
runs it.
