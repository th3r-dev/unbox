import type { Component } from "obsidian";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { ColladaLoader } from "three/examples/jsm/loaders/ColladaLoader.js";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { PLYLoader } from "three/examples/jsm/loaders/PLYLoader.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { TDSLoader } from "three/examples/jsm/loaders/TDSLoader.js";
import { TGALoader } from "three/examples/jsm/loaders/TGALoader.js";
import { TIFFLoader } from "three/examples/jsm/loaders/TIFFLoader.js";

const text = (b: Uint8Array) => new TextDecoder().decode(b);
const buffer = (b: Uint8Array) => b.slice().buffer;

function meshOf(geometry: THREE.BufferGeometry): THREE.Object3D {
	if (!geometry.getAttribute("normal")) geometry.computeVertexNormals();
	const vertexColors = Boolean(geometry.getAttribute("color"));
	return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: vertexColors ? 0xffffff : 0x9aa5b1, vertexColors, roughness: 0.6 }));
}

/** STL triangles with normals worked out from the triangles: many exporters write every facet normal as 0 0 0. */
export function stlGeometry(bytes: Uint8Array): THREE.BufferGeometry {
	const geometry = new STLLoader(offline).parse(buffer(bytes));
	geometry.computeVertexNormals();
	return geometry;
}

const IN_MEMORY = /^(blob|data):/i;
const EMPTY_IMAGE = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";

export function offlineUrl(url: string): string {
	return IN_MEMORY.test(url) ? url : EMPTY_IMAGE;
}

const offline = new THREE.LoadingManager();
offline.setURLModifier(offlineUrl);

const PARSERS: Record<string, (b: Uint8Array) => THREE.Object3D> = {
	obj: (b) => new OBJLoader(offline).parse(text(b)),
	stl: (b) => meshOf(stlGeometry(b)),
	ply: (b) => meshOf(new PLYLoader(offline).parse(buffer(b))),
	fbx: (b) => new FBXLoader(offline).parse(buffer(b), ""),
	dae: (b) => new ColladaLoader(offline).parse(text(b), "")?.scene ?? new THREE.Group(),
	"3ds": (b) => new TDSLoader(offline).parse(buffer(b), ""),
};

export function canParseModel(ext: string): boolean {
	return ext in PARSERS;
}

export function showModel(el: HTMLElement, bytes: Uint8Array, ext: string, owner: Component, onFirstFrame?: (canvas: HTMLCanvasElement) => void): string {
	const model = PARSERS[ext](bytes);
	const scene = new THREE.Scene();
	scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 2.2));
	const sun = new THREE.DirectionalLight(0xffffff, 2);
	sun.position.set(3, 5, 4);
	scene.add(sun, model);

	const box = new THREE.Box3().setFromObject(model);
	const size = box.getSize(new THREE.Vector3()).length() || 1;
	const center = box.getCenter(new THREE.Vector3());
	const camera = new THREE.PerspectiveCamera(45, 1, size / 1000, size * 100);
	camera.position.copy(center).add(new THREE.Vector3(0.6, 0.45, 0.8).multiplyScalar(size));

	const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
	renderer.setPixelRatio(window.devicePixelRatio);
	el.appendChild(renderer.domElement);
	const controls = new OrbitControls(camera, renderer.domElement);
	controls.target.copy(center);
	controls.enableDamping = true;
	controls.autoRotate = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

	const resize = () => {
		const w = el.clientWidth || 480;
		const h = el.clientHeight || 360;
		renderer.setSize(w, h, false);
		camera.aspect = w / h;
		camera.updateProjectionMatrix();
	};
	const observer = new ResizeObserver(resize);
	observer.observe(el);
	resize();
	renderer.render(scene, camera);
	onFirstFrame?.(renderer.domElement);
	renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });

	owner.register(() => {
		renderer.setAnimationLoop(null);
		observer.disconnect();
		controls.dispose();
		model.traverse((o) => {
			if (o instanceof THREE.Mesh) {
				(o.geometry as THREE.BufferGeometry).dispose();
				for (const m of ([] as THREE.Material[]).concat(o.material as THREE.Material)) m.dispose();
			}
		});
		renderer.dispose();
	});

	let vertices = 0;
	model.traverse((o) => { if (o instanceof THREE.Mesh) vertices += (o.geometry as THREE.BufferGeometry).getAttribute("position")?.count ?? 0; });
	const d = box.getSize(new THREE.Vector3());
	return `${vertices.toLocaleString()} vertices · ${d.x.toFixed(2)} × ${d.y.toFixed(2)} × ${d.z.toFixed(2)}`;
}

export function decodeRaster(bytes: Uint8Array, ext: string): ImageData {
	const isTga = ext === "tga";
	const tex = isTga ? new TGALoader().parse(buffer(bytes)) : new TIFFLoader().parse(buffer(bytes));
	const { width, height } = tex as { width: number; height: number };
	const data = new Uint8ClampedArray((tex as { data: ArrayLike<number> }).data);
	const out = new ImageData(width, height);
	const flip = isTga && (tex as { flipY?: boolean }).flipY;
	for (let y = 0; y < height; y++) {
		const src = (flip ? height - 1 - y : y) * width * 4;
		out.data.set(data.subarray(src, src + width * 4), y * width * 4);
	}
	return out;
}
