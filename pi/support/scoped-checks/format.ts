import { isRecord, messageOf } from "./files.ts";
import { parseGlob } from "./glob.ts";

// The data files of a check, under `.pi/checks/` of its root: `<name>.route.json` says when it applies and `<id>.body.json` what it
// reports. The creator and the loader share these parsers. An unknown field refuses the file, so neither can name a command.

export const ROUTE_SUFFIX = ".route.json";
export const BODY_SUFFIX = ".body.json";

/** When a check applies: the glob, the literal an added line holds, and the optional package and import evidence. */
export interface Route { id: string; path: string; trigger: string; package?: string; import?: string }
/** What a check reports, and the approved runner that decides instead of the literal match. */
export interface Body { fix: string; runner?: string }

const ID = { test: /^[a-z0-9][a-z0-9._-]{0,63}$/, says: "1 to 64 lowercase letters, digits, dots, underscores or hyphens" };
const PACKAGE = { test: /^(?:@[\w.-]{1,100}\/)?[\w.-]{1,100}$/, says: "a package name" };
const IMPORT = { test: /^[^\s'"`]{1,200}$/, says: "a module name" };
const TRIGGER = { test: /^(?=.*\S)[^\r\n]{1,500}$/, says: "literal text of one line, at most 500 characters" };
const FIX = { test: /^(?=[\s\S]*\S)[\s\S]{1,500}$/, says: "repair advice of at most 500 characters" };
const PATH = { test: /^[^\r\n]{1,500}$/, says: "a path glob" };

function field(raw: Record<string, unknown>, name: string, rule: { test: RegExp; says: string }): string {
	const value = raw[name];
	if (typeof value !== "string" || !rule.test.test(value)) throw new Error(`"${name}" must be ${rule.says}`);
	return value;
}
function only(raw: unknown, names: readonly string[]): Record<string, unknown> {
	if (!isRecord(raw)) throw new Error("must be a JSON object");
	const extra = Object.keys(raw).find((name) => !names.includes(name));
	if (extra !== undefined) throw new Error(`has an unknown field ${JSON.stringify(extra.slice(0, 40))}`);
	return raw;
}

export function parseRoute(value: unknown): Route {
	const raw = only(value, ["id", "path", "trigger", "package", "import"]);
	const route: Route = { id: field(raw, "id", ID), path: field(raw, "path", PATH), trigger: field(raw, "trigger", TRIGGER) };
	if (raw.package !== undefined) route.package = field(raw, "package", PACKAGE);
	if (raw.import !== undefined) route.import = field(raw, "import", IMPORT);
	try { parseGlob(route.path); } catch (error) { throw new Error(`"path" ${messageOf(error)}`); }
	return route;
}

export function parseBody(value: unknown): Body {
	const raw = only(value, ["fix", "runner"]);
	return { fix: field(raw, "fix", FIX), ...(raw.runner === undefined ? {} : { runner: field(raw, "runner", ID) }) };
}

/** The value of a JSON text; the error never quotes the text. */
export function parseJson(text: string): unknown {
	try { return JSON.parse(text.replace(/^\uFEFF/, "")); } catch { throw new Error("is not valid JSON"); }
}
