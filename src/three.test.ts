import assert from "node:assert/strict";
import { test } from "node:test";
import { offlineUrl } from "./three.ts";

void test("model textures never leave the machine", () => {
	for (const url of ["blob:app://obsidian.md/1234", "data:image/png;base64,AAAA", "DATA:image/png;base64,AAAA"]) assert.equal(offlineUrl(url), url);
	for (const url of ["https://tracker.example/pixel.png", "http://192.0.2.1/t.jpg", "//cdn.example/t.png", "textures/wood.jpg", "file:///etc/passwd", "app://local/Users/x/t.png", ""]) assert.match(offlineUrl(url), /^data:image\/gif;base64,/);
});
