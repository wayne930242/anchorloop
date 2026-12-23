import { dirname, join } from "node:path";
import { inside, kindOf, physical } from "./files.ts";

// Where checks may come from. pi-layers' library locates the checkouts and layers on each call and Pi supplies the session's project
// trust, so a decision changed on disk counts at the next edit.

export type Layers = Pick<typeof import("pi-layers"), "resolveLayers" | "logicalPath" | "readTrust" | "isTrusted" | "defaultTrustFile">;

/** A folder whose `.pi/checks/` counts, and the folder it stands for in the main checkout. */
export interface Source { root: string; logicalRoot: string }
export interface Checkout { root: string; logicalRoot: string }
/** The sources that apply to a folder, innermost first, and why others do not. */
export interface Situation { checkout?: Checkout; sources: Source[]; notes: string[] }

export interface Session { cwd: string; projectTrusted: boolean }

/**
 * The trusted sources for `path`: the session's checkout, the trusted layers inside it that hold the path, and the trusted layers around
 * the folder it stands for. A path in any other checkout has none, and another checkout of the same repository is no source.
 */
export function situate(layers: Layers, session: Session, path: string): Situation {
	const notes: string[] = [], root = layers.resolveLayers(session.cwd).location.checkoutRoot;
	if (!root) return { sources: [], notes: ["the session's folder is in no Git checkout"] };
	const checkout = { root, logicalRoot: layers.logicalPath(root) };
	const found = layers.resolveLayers(kindOf(path) === "folder" ? path : dirname(path));
	if (found.location.checkoutRoot !== root) return { checkout, sources: [], notes: [`the path is outside the session's checkout ${root}`] };
	const trust = layers.readTrust(layers.defaultTrustFile());
	if (trust.error) notes.push(`${trust.file} was refused, so no layer is trusted`);
	if (!session.projectTrusted) notes.push("Pi does not trust this project, so checks inside its checkout are off");
	const sources: Source[] = [];
	for (const layer of found.layers) {
		const within = inside(layer.root, root) !== undefined;
		if (within ? !session.projectTrusted : inside(layer.logicalRoot, checkout.logicalRoot) !== undefined) continue;
		if (layers.isTrusted(trust, layer.root, layer.logicalRoot)) sources.push({ root: layer.root, logicalRoot: layer.logicalRoot });
		else notes.push(`the layer ${layer.root} is not trusted in ${trust.file}`);
	}
	// A checkout that declares itself a layer answers to layer trust as well, even when its layer.json cannot be read.
	if (session.projectTrusted && !sources.some((source) => source.root === root)) {
		const declared = kindOf(join(root, ".pi", "layer.json")) !== "missing";
		if (!declared || layers.isTrusted(trust, checkout.root, checkout.logicalRoot)) {
			const nested = sources.findIndex((source) => inside(source.root, root) !== undefined);
			sources.splice(nested < 0 ? sources.length : nested, 0, { ...checkout });
		}
	}
	return { checkout, sources: sources.reverse(), notes };
}

/** `path` relative to a source: where it stands in the main checkout first, then where it is. */
export function pathsIn(source: Source, path: string, logical: string): string[] {
	return [...new Set([inside(logical, source.logicalRoot), inside(path, source.root)])].filter((rel): rel is string => rel !== undefined && rel !== "");
}

/** Whether a checks folder stands anywhere above `paths`: the only reason to report a resolver that does not run. */
export function hasChecks(paths: readonly string[]): boolean {
	return paths.some((path) => {
		for (let dir = physical(path); ; dir = dirname(dir)) if (kindOf(join(dir, ".pi", "checks")) !== "missing") return true; else if (dirname(dir) === dir) return false;
	});
}
