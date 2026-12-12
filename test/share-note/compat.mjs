import http from "node:http";
import { parseArgs } from "node:util";

export const DRAWN = new Set(["model", "raster", "font", "image"]);
const LIMIT = 1024 * 1024;

export function checkHtml(html, server) {
	const problems = [];
	if (html.length > LIMIT) problems.push(`shared HTML is ${html.length} bytes, over ${LIMIT}`);
	const leak = html.match(/(?<!blob:)app:\/\/[^"' )]+/);
	if (leak) problems.push(`vault path in the page: ${leak[0].slice(0, 80)}`);
	const roots = [...html.matchAll(/<div class="unbox is-embed"[^>]*data-unbox-kind="([a-z]+)"/g)];
	if (!roots.length) problems.push("no unbox embed wrapper in the page");
	const starts = roots.map((m) => m.index);
	starts.forEach((start, i) => {
		const kind = roots[i][1];
		const block = html.slice(start, starts[i + 1] ?? html.length);
		const name = block.match(/class="unbox-name">([^<]+)</)?.[1] ?? `embed ${i + 1}`;
		const still = block.match(/<img class="unbox-still"[^>]*src="([^"]+)"/);
		if (DRAWN.has(kind) && !still) problems.push(`${name}: ${kind} preview has no still`);
		if (still && !still[1].startsWith(server)) problems.push(`${name}: still was not uploaded (${still[1].slice(0, 40)})`);
	});
	return { embeds: roots.length, problems };
}

function selftest() {
	const server = "http://127.0.0.1:3100";
	const ok = `<p><span class="internal-embed unbox-embed"></span></p><div class="unbox is-embed" data-unbox-kind="model"><span class="unbox-name">a.fbx</span><div class="unbox-body"><img class="unbox-still" alt="x" src="${server}/files/abc.png"></div></div>`;
	const cases = [
		[ok, 0],
		[ok.replace(`${server}/files/abc.png`, "blob:app://obsidian.md/1"), 1],
		[ok.replace('<img class="unbox-still" alt="x" src="http://127.0.0.1:3100/files/abc.png">', ""), 1],
		[`${ok}<video src="app://a1b2/Users/me/vault/x.m4v">`, 1],
		[ok.replace('data-unbox-kind="model"', 'data-unbox-kind="csv"').replace(/<img[^>]+>/, ""), 0],
		["<p>no embeds</p>", 1],
		[ok + "x".repeat(LIMIT), 1],
	];
	cases.forEach(([html, want], i) => {
		const got = checkHtml(html, server).problems.length;
		if (got !== want) throw new Error(`selftest case ${i}: ${got} problems, want ${want}`);
	});
	console.log(`selftest: ${cases.length} cases pass`);
}

function proxy(target) {
	const log = [];
	const srv = http.createServer((req, res) => {
		const chunks = [];
		req.on("data", (c) => chunks.push(c));
		req.on("end", () => {
			const body = Buffer.concat(chunks);
			const up = http.request(new URL(req.url, target), { method: req.method, headers: req.headers }, (r) => {
				log.push({ path: req.url, filetype: req.headers["x-sharenote-filetype"] ?? "", bytes: body.length, status: r.statusCode, message: r.headers.message ?? "" });
				res.writeHead(r.statusCode, r.headers);
				r.pipe(res);
			});
			up.on("error", (e) => { log.push({ path: req.url, status: 599, message: e.message }); res.writeHead(502).end(); });
			up.end(body);
		});
	});
	return new Promise((resolve) => srv.listen(0, "127.0.0.1", () => resolve({ srv, log, url: `http://127.0.0.1:${srv.address().port}` })));
}

async function obsidian(port) {
	const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
	const page = pages.find((p) => p.type === "page" && p.url.startsWith("app:"));
	if (!page) throw new Error(`no Obsidian window on debugging port ${port}`);
	const ws = new WebSocket(page.webSocketDebuggerUrl);
	await new Promise((r, j) => { ws.addEventListener("open", r); ws.addEventListener("error", j); });
	let id = 0;
	const evaluate = (expression) => new Promise((resolve, reject) => {
		const my = ++id;
		ws.addEventListener("message", function on(e) {
			const m = JSON.parse(e.data);
			if (m.id !== my) return;
			ws.removeEventListener("message", on);
			if (m.result?.exceptionDetails) reject(new Error(m.result.exceptionDetails.exception?.description ?? "evaluation failed"));
			else resolve(m.result?.result?.value);
		});
		ws.send(JSON.stringify({ id: my, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } }));
	});
	return { evaluate, close: () => ws.close() };
}

function shareExpr(note, server, encrypted) {
	return `(async () => {
		const sn = app.plugins.plugins["share-note"];
		if (!sn) throw new Error("Share Note is not enabled in this vault");
		const saved = { server: sn.settings.server, shareUnencrypted: sn.settings.shareUnencrypted, shareStyleChosen: sn.settings.shareStyleChosen };
		Object.assign(sn.settings, { server: ${JSON.stringify(server)}, shareUnencrypted: ${!encrypted}, shareStyleChosen: true });
		const errors = [];
		const original = console.error;
		console.error = (...a) => { errors.push(a.map((x) => x?.message ?? String(x)).join(" ")); original(...a); };
		const notices = new Set();
		const watch = new MutationObserver(() => document.querySelectorAll(".notice").forEach((n) => notices.add(n.textContent)));
		watch.observe(document.body, { childList: true, subtree: true });
		try {
			const file = app.vault.getAbstractFileByPath(${JSON.stringify(note)});
			if (!file) throw new Error("note not found: ${note}");
			const leaf = app.workspace.getLeaf(false);
			await leaf.openFile(file);
			await new Promise((r) => setTimeout(r, 4000));
			await sn.uploadNote(true);
			let link;
			for (let i = 0; i < 60 && !link; i++) {
				await new Promise((r) => setTimeout(r, 500));
				link = app.metadataCache.getFileCache(file)?.frontmatter?.share_link;
			}
			return { link, errors, notices: [...notices] };
		} finally {
			watch.disconnect();
			console.error = original;
			Object.assign(sn.settings, saved);
		}
	})()`;
}

async function run({ server, cdp, note, mode }) {
	const ping = await fetch(`${server}/v1/ping`).then((r) => r.text()).catch(() => "");
	if (ping.trim() !== "ok") throw new Error(`no Share Note server at ${server}`);
	const { srv, log, url } = await proxy(server);
	const app = await obsidian(cdp);
	const rows = [];
	let failed = false;
	try {
		for (const m of mode === "both" ? ["short", "encrypted"] : [mode]) {
			log.length = 0;
			const r = await app.evaluate(shareExpr(note, url, m === "encrypted"));
			const problems = [];
			const shared = r.notices.some((n) => n.includes("has been shared"));
			if (!shared) problems.push(`share failed: ${r.notices.at(-1) ?? "no notice"}`);
			for (const e of log.filter((e) => e.status >= 400)) problems.push(`${e.path} ${e.filetype} -> ${e.status} ${e.message}`);
			for (const e of r.errors) problems.push(`console: ${e}`);
			let embeds = "-";
			if (m === "short" && r.link) {
				const page = new URL(r.link.replace(/#.*$/, ""));
				const html = await (await fetch(new URL(page.pathname, server))).text();
				const check = checkHtml(html, new URL(r.link).origin);
				embeds = check.embeds;
				problems.push(...check.problems);
			}
			const uploads = log.filter((e) => e.path.endsWith("/upload")).length;
			rows.push({ mode: m, link: r.link ?? "", uploads, embeds, problems });
			failed ||= problems.length > 0;
		}
	} finally {
		app.close();
		srv.close();
	}
	for (const row of rows) {
		console.log(`${row.problems.length ? "FAIL" : "PASS"} ${row.mode}: ${row.link} (${row.uploads} uploads, ${row.embeds} unbox embeds)`);
		for (const p of row.problems) console.log(`  - ${p}`);
	}
	return failed ? 1 : 0;
}

const { values } = parseArgs({
	options: {
		selftest: { type: "boolean" },
		server: { type: "string", default: "http://127.0.0.1:3100" },
		cdp: { type: "string", default: "9333" },
		note: { type: "string", default: "Samples.md" },
		mode: { type: "string", default: "both" },
	},
});

if (import.meta.url === `file://${process.argv[1]}`) {
	if (values.selftest) selftest();
	else process.exitCode = await run(values);
}
