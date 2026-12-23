// The lines a tool call added, numbered as in the resulting file. Undefined means the additions cannot be determined.

export interface Addition { line: number; text: string }

/** The additions of a single-file unified patch, checked against its hunk counts. */
export function patchAdditions(patch: unknown): Addition[] | undefined {
	if (typeof patch !== "string") return undefined;
	const lines = patch.split("\n"), added: Addition[] = [];
	let at = lines.findIndex((line) => line.startsWith("@@"));
	if (at < 0) return undefined;
	/** The run of changed lines being read: its removals, and one that ended the old file without a newline. */
	let removals: string[] = [], openEnd: string | undefined, last = "";
	/** Reads "\ No newline at end of file", which speaks of the line before it: gaining or losing the newline adds no line. */
	const unterminated = () => {
		if (last === "-") openEnd = removals.at(-1);
		else if (last === "+" && removals.includes(added.at(-1)!.text)) added.pop();
		last = "";
	};
	while (at < lines.length) {
		const hunk = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(lines[at++]);
		if (!hunk) return undefined;
		let removed = Number(hunk[1] ?? 1), kept = Number(hunk[3] ?? 1), line = Number(hunk[2]);
		while (removed > 0 || kept > 0) {
			const sign = lines[at]?.[0], text = lines[at++]?.slice(1).replace(/\r$/, "");
			if (sign === "\\") { unterminated(); continue; }
			if (sign === " ") { removals = []; openEnd = undefined; }
			else if (sign === "-") removals.push(text);
			else if (sign !== "+") return undefined;
			else if (text === openEnd) openEnd = undefined;
			else added.push({ line, text });
			last = sign === "+" && added.at(-1)?.line !== line ? "" : sign;
			if (sign !== "+") removed--;
			if (sign !== "-") { kept--; line++; }
			if (removed < 0 || kept < 0) return undefined;
		}
		for (; at < lines.length && (lines[at] === "" || lines[at][0] === "\\"); at++) if (lines[at]) unterminated();
		removals = []; openEnd = undefined;
	}
	return added;
}

/** Longest edit script the exact comparison follows. */
const STEPS = 1000;

const linesOf = (text: string) => {
	const lines = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
	if (lines.at(-1) === "") lines.pop();
	return lines;
};

/** The additions of a write: every line of a new file (`before` undefined), else the lines a shortest line diff adds. */
export function writeAdditions(before: string | undefined, after: string): Addition[] {
	const b = linesOf(after), a = before === undefined ? [] : linesOf(before);
	let lead = 0, tail = 0;
	while (lead < Math.min(a.length, b.length) && a[lead] === b[lead]) lead++;
	while (tail < Math.min(a.length, b.length) - lead && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
	const old = a.slice(lead, a.length - tail), now = b.slice(lead, b.length - tail);
	const known = new Set(old);
	// Past the bound, a line the old part does not hold anywhere is still certainly added; any other is left out.
	const indexes = old.length === 0 ? now.map((_, index) => index) : shortestAdditions(old, now) ?? now.flatMap((text, index) => known.has(text) ? [] : [index]);
	return indexes.map((index) => ({ line: lead + index + 1, text: now[index] }));
}

/** Myers' shortest edit script, keeping the indexes of `b` it inserts; undefined when it is longer than STEPS. */
function shortestAdditions(a: readonly string[], b: readonly string[]): number[] | undefined {
	const most = Math.min(a.length + b.length, STEPS), offset = most + 1, reach = new Int32Array(2 * most + 3), trace: Int32Array[] = [];
	for (let d = 0; d <= most; d++) {
		trace.push(reach.slice(offset - d - 1, offset + d + 2));
		for (let k = -d; k <= d; k += 2) {
			let x = k === -d || (k !== d && reach[offset + k - 1] < reach[offset + k + 1]) ? reach[offset + k + 1] : reach[offset + k - 1] + 1;
			while (x < a.length && x - k < b.length && a[x] === b[x - k]) x++;
			reach[offset + k] = x;
			if (x >= a.length && x - k >= b.length) return walkBack(trace, a.length, b.length);
		}
	}
	return undefined;
}

function walkBack(trace: readonly Int32Array[], x: number, y: number): number[] {
	const inserted: number[] = [];
	for (let d = trace.length - 1; d > 0; d--) {
		const reach = trace[d], at = (k: number) => reach[k + d + 1], k = x - y;
		const down = k === -d || (k !== d && at(k - 1) < at(k + 1));
		const previous = down ? k + 1 : k - 1;
		x = at(previous); y = x - previous;
		if (down) inserted.push(y);
	}
	return inserted.reverse();
}
