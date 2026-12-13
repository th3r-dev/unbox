import decode from "@audio/decode";
import { setIcon } from "obsidian";
import { type Ctx, button, toolbar } from "./ctx.ts";
import { paletteColors } from "./prefs.ts";

export function peaks(samples: Float32Array, buckets: number): [number, number][] {
	const out: [number, number][] = [];
	const step = samples.length / buckets;
	for (let b = 0; b < buckets; b++) {
		let lo = 0;
		let hi = 0;
		const end = Math.min(samples.length, Math.floor((b + 1) * step));
		for (let i = Math.floor(b * step); i < end; i++) {
			const v = samples[i];
			if (v < lo) lo = v;
			if (v > hi) hi = v;
		}
		out.push([lo, hi]);
	}
	return out;
}

export function clock(seconds: number): string {
	const s = Math.max(0, Math.floor(seconds));
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * The browser decodes MP3, AAC, FLAC, Vorbis, Opus and most WAV itself, resampled to the output rate,
 * so the file's own rate is unknown then. AIFF, WMA, QOA, CAF and odd WAVs fall back to the bundled
 * decoders, which keep it. esbuild.config.mjs bundles only those decoders.
 */
async function decodeAudio(ac: AudioContext, bytes: Uint8Array): Promise<{ buffer: AudioBuffer; fileRate?: number }> {
	try {
		return { buffer: await ac.decodeAudioData(bytes.slice().buffer) };
	} catch {
		const { channelData, sampleRate } = await decode(bytes.slice());
		if (!channelData.length || !channelData[0].length) throw new Error("No audio samples found");
		const buffer = ac.createBuffer(channelData.length, channelData[0].length, sampleRate);
		channelData.forEach((ch, i) => buffer.copyToChannel(new Float32Array(ch), i));
		return { buffer, fileRate: sampleRate };
	}
}

export async function showWave(c: Ctx, bytes: Uint8Array): Promise<void> {
	const ac = new AudioContext();
	const { buffer, fileRate } = await decodeAudio(ac, bytes);
	if (!buffer.numberOfChannels || !buffer.length) throw new Error("No audio samples found");
	const duration = buffer.duration;
	const first = buffer.getChannelData(0);

	const bar = toolbar(c.body, "Player");
	const play = button(bar, "play", "Play", () => toggle());
	const time = bar.createSpan({ cls: "unbox-time", text: `0:00 / ${clock(duration)}` });
	const channels = buffer.numberOfChannels === 1 ? "Mono" : `${buffer.numberOfChannels} channels`;
	const rate = fileRate ? ` · ${(fileRate / 1000).toFixed(1)} kHz` : "";
	bar.createSpan({ cls: "unbox-note", text: channels + rate });
	const canvas = c.body.createEl("canvas", { cls: "unbox-wave", attr: { role: "slider", "aria-label": "Position", tabindex: "0" } });

	let source: AudioBufferSourceNode | undefined;
	let startedAt = 0;
	let offset = 0;
	let frame = 0;
	const position = () => (source ? Math.min(duration, ac.currentTime - startedAt) : offset);

	const draw = () => {
		const w = (canvas.width = Math.max(300, canvas.clientWidth) * window.devicePixelRatio);
		const h = (canvas.height = 140 * window.devicePixelRatio);
		const g = canvas.getContext("2d");
		if (!g) return;
		const colors = paletteColors();
		const grad = g.createLinearGradient(0, 0, w, 0);
		colors.forEach((col, i) => grad.addColorStop(i / (colors.length - 1), col));
		const bars = Math.floor(w / (3 * window.devicePixelRatio));
		const p = peaks(first, bars);
		const done = position() / duration;
		p.forEach(([lo, hi], i) => {
			const x = (i / bars) * w;
			g.globalAlpha = i / bars <= done ? 1 : 0.45;
			g.fillStyle = grad;
			g.fillRect(x, h / 2 - (hi * h) / 2, 2 * window.devicePixelRatio, Math.max(1, ((hi - lo) * h) / 2));
		});
		time.setText(`${clock(position())} / ${clock(duration)}`);
		canvas.setAttribute("aria-valuetext", clock(position()));
	};

	const stop = () => {
		if (!source) return;
		offset = position();
		source.onended = null;
		source.stop();
		source = undefined;
		window.cancelAnimationFrame(frame);
		setPlayIcon(false);
	};
	const start = () => {
		if (offset >= duration) offset = 0;
		source = ac.createBufferSource();
		source.buffer = buffer;
		source.connect(ac.destination);
		source.onended = () => { offset = duration; source = undefined; setPlayIcon(false); draw(); };
		startedAt = ac.currentTime - offset;
		source.start(0, offset);
		setPlayIcon(true);
		const tick = () => { draw(); frame = window.requestAnimationFrame(tick); };
		tick();
	};
	function setPlayIcon(playing: boolean) {
		play.setAttribute("aria-label", playing ? "Pause" : "Play");
		setIcon(play, playing ? "pause" : "play");
	}
	const toggle = () => { if (source) stop(); else start(); };
	const seek = (fraction: number) => {
		const playing = Boolean(source);
		if (playing) stop();
		offset = Math.max(0, Math.min(1, fraction)) * duration;
		if (playing) start(); else draw();
	};
	canvas.addEventListener("click", (e) => { const r = canvas.getBoundingClientRect(); seek((e.clientX - r.left) / r.width); });
	canvas.addEventListener("keydown", (e) => {
		if (e.key === "ArrowRight") seek((position() + 5) / duration);
		if (e.key === "ArrowLeft") seek((position() - 5) / duration);
		if (e.key === " ") { e.preventDefault(); toggle(); }
	});
	const ro = new ResizeObserver(draw);
	ro.observe(canvas);
	c.owner.register(() => { stop(); ro.disconnect(); void ac.close(); });
	draw();
}
