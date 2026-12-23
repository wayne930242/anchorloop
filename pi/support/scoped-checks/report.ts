import type { Addition } from "./delta.ts";
import { oneLine } from "./files.ts";

const REPORT_BYTES = 4096, LINES_SHOWN = 10;

/** `src/a.ts:3,9`, with the rest of a long list counted. */
export function place(shown: string, additions: readonly Addition[]): string {
	const more = additions.length - LINES_SHOWN;
	return `${shown}:${additions.slice(0, LINES_SHOWN).map((addition) => addition.line).join(",")}${more > 0 ? ` (+${more} lines)` : ""}`;
}

/** The diagnostics as one line each, within 4 KiB; undefined when there are none. */
export function report(diagnostics: readonly string[]): string | undefined {
	const lines = diagnostics.map(oneLine), kept: string[] = [];
	const text = () => [...kept, ...(kept.length < lines.length ? [`… ${lines.length - kept.length} more scoped check lines`] : [])].join("\n");
	if (!lines.length) return undefined;
	for (const line of lines) {
		kept.push(line);
		if (Buffer.byteLength(text()) > REPORT_BYTES) { kept.pop(); break; }
	}
	return text();
}
