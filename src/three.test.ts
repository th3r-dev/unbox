import assert from "node:assert/strict";
import { test } from "node:test";
import { offlineUrl, stlGeometry } from "./three.ts";

void test("model textures never leave the machine", () => {
	for (const url of ["blob:app://obsidian.md/1234", "data:image/png;base64,AAAA", "DATA:image/png;base64,AAAA"]) assert.equal(offlineUrl(url), url);
	for (const url of ["https://tracker.example/pixel.png", "http://192.0.2.1/t.jpg", "//cdn.example/t.png", "textures/wood.jpg", "file:///etc/passwd", "app://local/Users/x/t.png", ""]) assert.match(offlineUrl(url), /^data:image\/gif;base64,/);
});

void test("STL normals come from the triangles, not the file's 0 0 0", () => {
	const facet = (a: number[], b: number[], c: number[]) => `facet normal 0 0 0\nouter loop\n${[a, b, c].map((v) => `vertex ${v.join(" ")}`).join("\n")}\nendloop\nendfacet`;
	const ascii = `solid t\n${facet([0, 0, 0], [1, 0, 0], [0, 1, 0])}\n${facet([0, 0, 0], [0, 0, 1], [1, 0, 0])}\nendsolid t\n`;
	const normals = stlGeometry(new TextEncoder().encode(ascii)).getAttribute("normal");
	assert.equal(normals.count, 6);
	for (let i = 0; i < normals.count; i++) assert.ok(Math.abs(Math.hypot(normals.getX(i), normals.getY(i), normals.getZ(i)) - 1) < 1e-6);
	assert.deepEqual([normals.getX(0), normals.getY(0), normals.getZ(0)], [0, 0, 1]);
	assert.deepEqual([normals.getX(3), normals.getY(3), normals.getZ(3)], [0, 1, 0]);
});
