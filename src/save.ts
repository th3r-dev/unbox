export type TrackState = "dirty" | "busy" | "saved" | "error";

export interface TrackerOptions {
	/** Milliseconds after the last change before an autosave. */
	delay: number;
	autosave: () => boolean;
	/** Writes the current content to the file. */
	write: () => Promise<void>;
	onState: (state: TrackState) => void;
	onError?: (e: unknown) => void;
	/** The window's timers in Obsidian; tests pass Node's. */
	timers: Pick<Window, "setTimeout" | "clearTimeout">;
}

/** Unsaved-change bookkeeping shared by every editor: autosave, explicit save, save on close. */
export class Tracker {
	dirty = false;
	private timer?: number;
	private queue: Promise<void> = Promise.resolve();

	private o: TrackerOptions;
	constructor(o: TrackerOptions) { this.o = o; }

	changed(): void {
		this.dirty = true;
		this.o.onState("dirty");
		this.cancel();
		if (this.o.autosave()) this.timer = this.o.timers.setTimeout(() => void this.save(), this.o.delay);
	}

	/** Writes now if anything changed. Saves run one after another, never at once. */
	save(): Promise<void> {
		this.cancel();
		this.queue = this.queue.then(() => this.run());
		return this.queue;
	}

	/** Resolves when every save started so far has finished. */
	idle(): Promise<void> {
		return this.queue;
	}

	/** For a closing editor: "saved" when it wrote (autosave on), "dropped" when changes are lost. */
	close(): "clean" | "saved" | "dropped" {
		this.cancel();
		if (!this.dirty) return "clean";
		if (!this.o.autosave()) return "dropped";
		void this.save();
		return "saved";
	}

	private cancel(): void {
		if (this.timer !== undefined) this.o.timers.clearTimeout(this.timer);
		this.timer = undefined;
	}

	private async run(): Promise<void> {
		if (!this.dirty) return;
		this.dirty = false;
		this.o.onState("busy");
		try {
			await this.o.write();
			if (!this.dirty) this.o.onState("saved");
		} catch (e) {
			this.dirty = true;
			this.o.onState("error");
			this.o.onError?.(e);
		}
	}
}
