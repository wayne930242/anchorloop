import { readRegular } from "./files.ts";

const FILE_BYTES = 1024 * 1024, HELD_BYTES = 8 * FILE_BYTES;

/** A write's target before it ran: `known` is false when that cannot be told. */
interface Held { path: string; bytes: number; known: boolean; text?: string }

/** The preimages of the writes in flight. Each is held from its call to its end, blocked calls included. */
export function preimages() {
	const held = new Map<string, Held>();
	return {
		/** Records a mutation of the physical `path`; a write also keeps what the file holds now. */
		begin(id: string, tool: "edit" | "write", path: string): void {
			const others = [...held.values()], entry: Held = { path, bytes: 0, known: false };
			held.set(id, entry);
			// Calls of one batch start together: another mutation of this file still in flight will run first.
			if (tool === "edit" || others.some((other) => other.path === path)) return;
			const room = HELD_BYTES - others.reduce((sum, other) => sum + other.bytes, 0);
			const file = readRegular(path, Math.min(FILE_BYTES, room));
			if (file && "error" in file) return;
			Object.assign(entry, { known: true, text: file?.text, bytes: Buffer.byteLength(file?.text ?? "") });
		},
		/** The preimage of a write to `path`: `{ text }`, with `text` undefined for a new file. */
		take(id: string, path: string): { text: string | undefined } | undefined {
			const entry = held.get(id);
			return entry?.known && entry.path === path ? { text: entry.text } : undefined;
		},
		end: (id: string) => void held.delete(id),
		clear: () => held.clear(),
	};
}
