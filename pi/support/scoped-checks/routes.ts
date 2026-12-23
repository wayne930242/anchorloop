import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Addition } from "./delta.ts";
import { kindOf, messageOf, readRegular } from "./files.ts";
import { type Body, BODY_SUFFIX, parseBody, parseJson, parseRoute, type Route, ROUTE_SUFFIX } from "./format.ts";
import { matchesGlob, parseGlob } from "./glob.ts";
import { evidenceFor, importsModule, importsOf, type Manifest, nearestManifest } from "./packages.ts";
import { pathsIn, type Source } from "./sources.ts";

// Routing: which checks an edit selects. Only route files are read here; the caller reads the body of a selected check.

const ROUTE_BYTES = 8 * 1024, ROUTES_PER_SOURCE = 128;

export const checksDir = (source: Source) => join(source.root, ".pi", "checks");
/** A problem in a check's data; `stamp` tells one version of the file from the next. */
export interface Problem { file: string; message: string; stamp: string }
export interface RouteFile { file: string; route: Route }

/** The route files of a source. A malformed one is a problem of its own; a folder reached through a link is not read at all. */
export function loadRoutes(source: Source): { routes: RouteFile[]; problems: Problem[] } {
	const dir = checksDir(source), kinds = [kindOf(dirname(dir)), kindOf(dir)];
	if (kinds.includes("missing")) return { routes: [], problems: [] };
	if (kinds.includes("other")) return { routes: [], problems: [{ file: dir, message: "is reached through a link or is no folder", stamp: "" }] };
	let names: string[];
	try { names = readdirSync(dir).filter((name) => name.endsWith(ROUTE_SUFFIX)).sort(); } catch (error) { return { routes: [], problems: [{ file: dir, message: messageOf(error), stamp: "" }] }; }
	const routes: RouteFile[] = [], problems: Problem[] = [];
	if (names.length > ROUTES_PER_SOURCE) problems.push({ file: dir, message: `holds ${names.length} routes; only the first ${ROUTES_PER_SOURCE} count`, stamp: "" });
	for (const name of names.slice(0, ROUTES_PER_SOURCE)) {
		const file = join(dir, name), read = readRegular(file, ROUTE_BYTES);
		if (!read) continue;
		if ("error" in read) { problems.push({ file, message: read.error, stamp: read.stamp }); continue; }
		try { routes.push({ file, route: parseRoute(parseJson(read.text)) }); } catch (error) { problems.push({ file, message: messageOf(error), stamp: read.stamp }); }
	}
	return { routes, problems };
}

/** The body of a selected check, read only now. */
export function loadBody(source: Source, id: string): Body | Problem {
	const file = join(checksDir(source), id + BODY_SUFFIX), read = readRegular(file, ROUTE_BYTES);
	if (!read || "error" in read) return { file, message: read?.error ?? "is missing", stamp: read?.stamp ?? "" };
	try { return parseBody(parseJson(read.text)); } catch (error) { return { file, message: messageOf(error), stamp: read.stamp }; }
}

/** The file an edit changed. The manifest and the text are looked up once, when a route first asks. */
export interface Subject {
	/** Physical path, and the path it stands for in the main checkout. */
	path: string;
	logical: string;
	additions: readonly Addition[];
	manifest(): Manifest | undefined;
	imports(): readonly string[] | undefined;
}
export function subjectOf(path: string, logical: string, checkout: string, additions: readonly Addition[], text: () => string | undefined): Subject {
	let manifest: { value: Manifest | undefined } | undefined, imports: { value: string[] | undefined } | undefined;
	return {
		path, logical, additions,
		manifest: () => (manifest ??= { value: nearestManifest(dirname(path), checkout) }).value,
		imports: () => { if (!imports) { const source = text(); imports = { value: source === undefined ? undefined : importsOf(source) }; } return imports.value; },
	};
}

export interface Match { path: string; additions: Addition[] }
/** One route against the edit: what it matched, or the first condition that rejected it. */
export function matchRoute({ route }: RouteFile, source: Source, subject: Subject): Match | { rejected: string } {
	const globs = parseGlob(route.path), paths = pathsIn(source, subject.path, subject.logical), path = paths.find((rel) => matchesGlob(globs, rel));
	if (path === undefined) return { rejected: `path: ${paths[0] ?? subject.path} is outside ${route.path}` };
	const additions = subject.additions.filter((line) => line.text.includes(route.trigger));
	if (!additions.length) return { rejected: `trigger: no added line holds ${JSON.stringify(route.trigger)}` };
	if (route.package !== undefined) {
		const manifest = subject.manifest();
		if (!manifest?.dependencies.has(route.package)) return { rejected: `package: the nearest package.json does not name ${route.package}` };
		if (manifest.families.length > 1 && !importsModule(subject.imports(), evidenceFor(route.package))) {
			return { rejected: `package: the nearest package.json holds ${manifest.families.join(" and ")}, and the file does not import ${route.package}` };
		}
	}
	if (route.import !== undefined && !importsModule(subject.imports(), [route.import])) return { rejected: `import: the file does not import ${route.import}` };
	return { path, additions };
}

/** Every route of every source with its outcome. For an ID, the innermost source with a matching route decides; a second route of that ID there, matching or not, voids it, since both name one body. */
export type Verdict = RouteFile & { source: Source } & ({ outcome: "selected"; match: Match } | { outcome: "duplicate"; files: string[] } | { outcome: "shadowed"; by: string } | { outcome: "rejected"; reason: string });

export function judgeRoutes(sources: readonly Source[], subject: Subject): { verdicts: Verdict[]; problems: Problem[] } {
	const verdicts: Verdict[] = [], problems: Problem[] = [], decided = new Map<string, string>();
	for (const source of sources) {
		const loaded = loadRoutes(source), decidedHere = new Map<string, string>();
		problems.push(...loaded.problems);
		for (const entry of loaded.routes) {
			const { id } = entry.route, by = decided.get(id), found = matchRoute(entry, source, subject);
			const twins = loaded.routes.filter((other) => other.route.id === id);
			if ("rejected" in found) verdicts.push({ ...entry, source, outcome: "rejected", reason: found.rejected });
			else if (by !== undefined) verdicts.push({ ...entry, source, outcome: "shadowed", by });
			else {
				decidedHere.set(id, source.root);
				verdicts.push(twins.length > 1 ? { ...entry, source, outcome: "duplicate", files: twins.map((twin) => twin.file) } : { ...entry, source, outcome: "selected", match: found });
			}
		}
		for (const [id, root] of decidedHere) decided.set(id, root);
	}
	return { verdicts, problems };
}
