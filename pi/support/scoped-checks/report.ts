import type { Addition } from "./delta.ts";
import { oneLine } from "./files.ts";

const REPORT_BYTES = 4096, LINES_SHOWN = 10;

/** `src/a.ts:3,9`, with the rest of a long list counted. */
export function place(shown: string, additions: readonly Addition[]): string {
	const more = additions.length - LINES_SHOWN;
	return `${shown}:${additions.slice(0, LINES_SHOWN).map((addition) => addition.line).join(",")}${more > 0 ? ` (+${more} lines)` : ""}`;
}

/** The first diagnostics that fit in 4 KiB, one line each, and how many those are. */
export function report(diagnostics: readonly string[]): { text: string; kept: number } {
	const lines = diagnostics.map(oneLine), kept: string[] = [];
	const text = () => [...kept, ...(kept.length < lines.length ? [`… ${lines.length - kept.length} more scoped check lines`] : [])].join("\n");
	for (const line of lines) {
		kept.push(line);
		if (Buffer.byteLength(text()) > REPORT_BYTES) { kept.pop(); break; }
	}
	return { text: text(), kept: kept.length };
}
