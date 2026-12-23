import { spawn } from "node:child_process";
import { accessSync, constants, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, parse, resolve, sep } from "node:path";
import { inside, isRecord, physical, readRegular } from "./files.ts";
import { parseJson } from "./format.ts";
import type { Match } from "./routes.ts";
import type { Checkout, Layers, Source } from "./sources.ts";

// Approved runners. The user's registry beside Pi's own settings is the only place that names a program; a check names an entry by ID.

const REGISTRY_BYTES = 256 * 1024, REQUEST_BYTES = 64 * 1024, OUTPUT_BYTES = 16 * 1024, TIMEOUT_MS = 2000, AT_ONCE = 4;

export interface Approval { program: string; args: string[] }
export type Outcome = "clean" | "finding" | { unavailable: string };

/** `<agent dir>/anchorloop-runners.json`, beside pi-layers' trust file. */
export const registryFile = (layers: Layers) => join(dirname(layers.defaultTrustFile()), "anchorloop-runners.json");

/**
 * The user's approval of runner `id` for a check of `source` in `checkout`, or why there is none. Linked worktrees share it: both are
 * compared as the folders they stand for. `sources` are all that apply; none of them may hold the registry or the program.
 */
export function approvalOf(layers: Layers, id: string, source: Source, checkout: Checkout, sources: readonly Source[]): Approval | { unavailable: string } {
	const file = registryFile(layers), real = physical(file), placed = join(physical(dirname(file)), basename(file));
	const refuse = (why: string) => ({ unavailable: `runner "${id}" ${why}` });
	// A source around Pi's settings folder, such as a home folder, is the user's own. A registry merely linked into a source is that source's file.
	const roots = [checkout.root, checkout.logicalRoot, ...sources.flatMap(({ root, logicalRoot }) => [root, logicalRoot]).filter((root) => inside(placed, root) === undefined)];
	if ([placed, real].some((path) => within(layers, path, roots))) return refuse(`has no approval outside the project: ${file} is inside its checkout or a layer`);
	const read = readRegular(real, REGISTRY_BYTES), missing = refuse(`is not approved in ${file} for source ${source.logicalRoot} and checkout ${checkout.logicalRoot}`);
	if (!read) return missing;
	let runners: unknown;
	try { const raw = "error" in read ? undefined : parseJson(read.text); runners = isRecord(raw) ? raw.runners : undefined; } catch { /* Reported below. */ }
	if (!Array.isArray(runners)) return refuse(`is not approved: ${file} must hold a "runners" list`);
	const names = (value: unknown, root: string) => typeof value === "string" && isAbsolute(value) && physical(value) === root;
	const entries = runners.filter((entry) => isRecord(entry) && entry.id === id && names(entry.source, source.logicalRoot) && names(entry.checkout, checkout.logicalRoot));
	if (!entries.length) return missing;
	if (entries.length > 1) return refuse(`is approved more than once for this source in ${file}`);
	const { program, args = [] } = entries[0] as Record<string, unknown>;
	if (typeof program !== "string" || !isAbsolute(program) || !Array.isArray(args) || !args.every((arg) => typeof arg === "string")) return refuse("needs an absolute program and a list of text arguments");
	const named = (arg: string) => roots.some((root) => arg === root || arg.includes(root + sep)) || [arg, arg.slice(arg.indexOf("=") + 1)].some((path) => isAbsolute(path) && within(layers, path, roots));
	if (within(layers, program, roots) || args.some(named)) return refuse("names a path the project controls");
	try { if (!statSync(program).isFile()) throw new Error(); accessSync(program, constants.X_OK); } catch { return refuse("has no executable program"); }
	return { program, args };
}

/** Whether `path`, as written, with links resolved, or as the place it stands for, is at or below one of `roots`. */
const within = (layers: Layers, path: string, roots: readonly string[]) => {
	const real = physical(path), places = [resolve(path), real, layers.logicalPath(real)];
	return roots.some((root) => places.some((place) => inside(place, root) !== undefined));
};

let running = 0;
const waiting: (() => void)[] = [];

/** Runs an approved program on the matched additions. At most four run at a time across all edits. */
export async function runApproved({ program, args }: Approval, match: Match, signal?: AbortSignal): Promise<Outcome> {
	const request = `${JSON.stringify({ path: match.path, additions: match.additions })}\n`;
	if (Buffer.byteLength(request) > REQUEST_BYTES) return { unavailable: `the matched lines exceed ${REQUEST_BYTES} bytes` };
	if (running >= AT_ONCE) await new Promise<void>((go) => waiting.push(go)); else running++;
	try { return await execute(program, args, request, signal); } catch { return { unavailable: "could not be started" }; } finally { const next = waiting.shift(); if (next) next(); else running--; }
}

const POSIX = process.platform !== "win32";
/** Nothing of the session's environment reaches a runner; Windows cannot start a program without its system folder. */
const environment = (): NodeJS.ProcessEnv => POSIX ? { PATH: "/usr/bin:/bin", LANG: "C" } : { SystemRoot: process.env.SystemRoot };

function execute(program: string, args: string[], request: string, signal?: AbortSignal): Promise<Outcome> {
	return new Promise((done) => {
		if (signal?.aborted) return done({ unavailable: "cancelled" });
		const child = spawn(program, args, { cwd: parse(process.execPath).root, env: environment(), shell: false, detached: POSIX, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
		// First of all: out of descriptors, the child has no streams and this event is all that comes.
		child.on("error", () => settle({ unavailable: "could not be started" }));
		let size = 0, exited = false, settled = false;
		/** Ends the runner with the processes it started: they share its group. */
		const kill = () => { try { if (POSIX && child.pid) process.kill(-child.pid, "SIGKILL"); else child.kill("SIGKILL"); } catch { /* Already gone. */ } };
		const settle = (outcome: Outcome) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			signal?.removeEventListener("abort", cancel);
			if (!exited) kill();
			for (const stream of [child.stdin, child.stdout, child.stderr]) stream?.destroy();
			done(outcome);
		};
		const cancel = () => settle({ unavailable: "cancelled" });
		const timer = setTimeout(() => settle({ unavailable: `timed out after ${TIMEOUT_MS} ms` }), TIMEOUT_MS);
		signal?.addEventListener("abort", cancel, { once: true });
		const count = (chunk: Buffer) => { size += chunk.length; if (size > OUTPUT_BYTES) settle({ unavailable: `wrote more than ${OUTPUT_BYTES} bytes of output` }); };
		child.stdout?.on("data", count);
		child.stderr?.on("data", count);
		// A runner that decides without reading its input closes the pipe early.
		child.stdin?.on("error", () => {});
		child.on("exit", () => { exited = true; kill(); });
		child.on("close", (code) => settle(code === 0 ? "clean" : code === 1 ? "finding" : { unavailable: code === null ? "ended by a signal" : `exited with ${code}` }));
		child.stdin?.end(request);
	});
}
