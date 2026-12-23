// Path globs of a check: `**` crosses folders as a whole segment, `*` and `?` stay in one, `{a,b}` lists alternatives.
// Everything else is literal, so `[id]` names a route folder. Matching backtracks to the last star only, which bounds its time.

const ALTERNATIVES = 64;

function expand(glob: string): string[] {
	let out = [""];
	for (const part of glob.split(/(\{[^{}]*\})/)) {
		const options = part.startsWith("{") && part.endsWith("}") ? part.slice(1, -1).split(",") : [part];
		out = out.flatMap((head) => options.map((option) => head + option));
		if (out.length > ALTERNATIVES) throw new Error(`has more than ${ALTERNATIVES} alternatives`);
	}
	return out;
}

/** The glob's alternatives as path segments; throws the reason a glob is refused. */
export function parseGlob(glob: string): string[][] {
	if (/[{}]/.test(glob.replace(/\{[^{}]*\}/g, ""))) throw new Error("has unbalanced or nested braces");
	return expand(glob).map((path) => {
		const segments = path.split("/");
		if (path.includes("\\") || /^[A-Za-z]:/.test(path) || segments.some((segment) => ["", ".", ".."].includes(segment))) throw new Error("must be a path relative to its root, with / separators");
		return segments;
	});
}

/** Whether `pattern` covers `items`, where a star item covers any number of them. */
function covers(pattern: readonly string[], items: readonly string[], star: string, same: (token: string, item: string) => boolean): boolean {
	let at = 0, lastStar = -1, resume = 0;
	for (let i = 0; i < items.length; ) {
		if (pattern[at] === star) { lastStar = at++; resume = i; }
		else if (at < pattern.length && same(pattern[at], items[i])) { at++; i++; }
		else if (lastStar >= 0) { at = lastStar + 1; i = ++resume; }
		else return false;
	}
	while (pattern[at] === star) at++;
	return at === pattern.length;
}
const segment = (pattern: string, name: string) => covers([...pattern], [...name], "*", (token, char) => token === "?" || token === char);

export const matchesGlob = (globs: readonly string[][], path: string) => globs.some((glob) => covers(glob, path.split("/"), "**", segment));
