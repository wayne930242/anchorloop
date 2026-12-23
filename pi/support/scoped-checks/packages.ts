import { dirname, join } from "node:path";
import { isRecord, readRegular } from "./files.ts";
import { parseJson } from "./format.ts";

// Evidence that a file belongs to a package's framework: the nearest package.json, and what the file itself imports.

const MANIFEST_BYTES = 1024 * 1024, SOURCE_CHARS = 256 * 1024;

/** Packages that mean a UI framework. A manifest with two of these families cannot tell which one a file uses. */
const FAMILIES: Record<string, readonly string[]> = {
	react: ["react", "react-dom", "react-native", "next"],
	preact: ["preact"],
	vue: ["vue", "nuxt"],
	svelte: ["svelte", "@sveltejs/kit"],
	solid: ["solid-js", "@solidjs/start"],
	angular: ["@angular/core"],
	lit: ["lit", "lit-element"],
	qwik: ["@builder.io/qwik", "@qwik.dev/core"],
	ember: ["ember-source"],
	alpine: ["alpinejs"],
};

export interface Manifest { dependencies: ReadonlySet<string>; families: readonly string[] }

/** The nearest package.json from `dir` up to `checkout`; undefined when there is none or it cannot be read, so nothing matches. */
export function nearestManifest(dir: string, checkout: string): Manifest | undefined {
	for (let at = dir; ; at = dirname(at)) {
		const file = readRegular(join(at, "package.json"), MANIFEST_BYTES);
		if (file) {
			if ("error" in file) return undefined;
			try { return manifestOf(parseJson(file.text)); } catch { return undefined; }
		}
		if (at === checkout || dirname(at) === at) return undefined;
	}
}

function manifestOf(raw: unknown): Manifest | undefined {
	if (!isRecord(raw)) return undefined;
	const dependencies = new Set(["dependencies", "devDependencies", "peerDependencies"].flatMap((name) => isRecord(raw[name]) ? Object.keys(raw[name]) : []));
	return { dependencies, families: Object.keys(FAMILIES).filter((family) => FAMILIES[family].some((name) => dependencies.has(name))) };
}

/** Module names that show `name`'s framework in use. */
export const evidenceFor = (name: string): readonly string[] => Object.values(FAMILIES).find((names) => names.includes(name)) ?? [name];

const TOKENS = /\/\*[\s\S]*?(?:\*\/|$)|<!--[\s\S]*?(?:-->|$)|\/\/[^\n]*|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\[\s\S])*`/g;
const IMPORTS = /(?<![.\w$])(?:(?:import|export)\b[^;\u0000]{0,1000}?\bfrom\s*|import\s*|(?:import|require)\s*\(\s*)\u0000(\d+)\u0000/g;

/** The modules a JavaScript or TypeScript text imports, leaving out comments and quoted code; undefined when it is too long to scan. */
export function importsOf(text: string): string[] | undefined {
	if (text.length > SOURCE_CHARS) return undefined;
	const strings: string[] = [];
	const code = text.replaceAll("\u0000", " ").replace(TOKENS, (token) => /^["'`]/.test(token) ? `\u0000${strings.push(token.slice(1, -1)) - 1}\u0000` : " ");
	return [...code.matchAll(IMPORTS)].map((match) => strings[Number(match[1])]);
}
export const importsModule = (imports: readonly string[] | undefined, names: readonly string[]) =>
	imports?.some((module) => names.some((name) => module === name || module.startsWith(`${name}/`))) ?? false;
