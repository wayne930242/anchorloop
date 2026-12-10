/**
 * The close guard's question to pi-todo-ledger (CONTRACT.md, Event `todo:phase`): whether each branch-bound todo with a check would
 * complete now, and what its check still lacks. The ledger answers from its completion gate, on the runs it witnessed, those of
 * children launched on the todo included, so the guard never re-derives a bound check. No answer within `ms`, a rejection, a reply
 * outside the contract, or a todo the answer leaves out keeps the guard's own reading of that todo. A completable todo keeps quiet only
 * while its scope's changes are committed: the ledger judges the head, and an uncommitted change is on no head. Reads git.
 */
import { execFileSync } from "node:child_process";
import { dirname, relative } from "node:path";
import { type Lacks, repoRoot, type Verdict } from "./close-guard-rules.ts";

type Bus = { emit(channel: string, data: unknown): void };
type Judged = Lacks & { completable: boolean };
const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/** git's output, or `undefined` when it fails or is not installed. */
const git = (args: string[], cwd?: string) => {
	try { return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 3000 }); } catch { return undefined; }
};

/** Whether a checkout holds an uncommitted change (untracked files included) to any of `paths`, or git cannot say. */
export function uncommitted(paths: readonly string[]): boolean {
	const roots = new Map<string, string[]>();
	for (const path of paths) { const root = repoRoot(dirname(path)); roots.set(root, [...roots.get(root) ?? [], relative(root, path)]); }
	return [...roots].some(([root, inside]) => git(["status", "--porcelain", "--untracked-files=normal", "--", ...inside], root)?.trim() !== "");
}

/** The bound branch's head, as the ledger reads it, or `undefined`. */
export function headOf(bind: { repo: string; ref: string }): string | undefined {
	const out = bind.repo ? git(["--git-dir", bind.repo, "rev-parse", "--verify", "--quiet", `refs/heads/${bind.ref}^{commit}`])?.trim() : undefined;
	return out && /^[0-9a-f]{40,64}$/.test(out) ? out : undefined;
}

/** The ledger's raw reports by uid, or `undefined` when no ledger answered in `ms` (none loaded, another version, a rejection). */
export async function askPhase(events: Bus, session: string, items: string[], ms = 6000): Promise<Record<string, unknown> | undefined> {
	// `fresh`: the guard settles right after commits, which a cached head would miss.
	const req: { v: 1; session: string; items: string[]; fresh: true; out?: Promise<unknown> } = { v: 1, session, items, fresh: true, out: undefined };
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		events.emit("todo:phase", req);
		if (!req.out) return undefined;
		const late = new Promise<undefined>(done => { timer = setTimeout(done, ms, undefined); });
		const reply = await Promise.race([req.out, late]);
		return isRecord(reply) && isRecord(reply.items) ? reply.items : undefined;
	} catch {
		return undefined;
	} finally {
		clearTimeout(timer);
	}
}

/** One report, checked against the contract's `PhaseReport`; `undefined` for anything else. */
export function phaseReport(x: unknown): Judged | undefined {
	if (!isRecord(x) || typeof x.completable !== "boolean") return undefined;
	const m = x.missing ?? {}, text = (y: unknown) => y === undefined || typeof y === "string";
	if (!isRecord(m) || !text(m.runner) || !text(x.head) || !text(x.reason)) return undefined;
	const strings = (y: unknown) => y === undefined ? [] : Array.isArray(y) && y.every(c => typeof c === "string") ? y as string[] : undefined;
	const verdicts = m.verdicts === undefined ? [] : Array.isArray(m.verdicts) && m.verdicts.every(v => isRecord(v) && Number.isSafeInteger(v.index))
		? m.verdicts.map(v => v.index as number) : undefined;
	const commands = strings(m.commands), red = strings(m.red);
	if (!commands || !red || !verdicts) return undefined;
	return { completable: x.completable, commands, red, verdicts, runner: m.runner as string | undefined, head: x.head as string | undefined, reason: x.reason as string | undefined };
}

/** The verdict as the ledger judges it: quiet when the todo would complete with its changes committed, else due with what it lacks. */
export function applyPhase(v: Verdict, report: unknown): Verdict {
	const r = phaseReport(report);
	if (!r) return v;
	// Completable on a head without the change: the branch's reading stands, and its line asks for the commit.
	if (r.completable) return uncommitted(v.paths ?? []) ? { ...v, uncommitted: true } : { ...v, red: false, handoff: undefined };
	const { completable: _, ...lacks } = r;
	return { ...v, red: true, missing: lacks.commands, handoff: undefined, phase: lacks };
}

/**
 * The verdicts with each bound todo's judged by the ledger, asked once for all those with a uid; synchronous when none is due. A
 * verdict line the ledger did not shape names the bound branch's head.
 */
export function judgeBound(verdicts: Verdict[], events: Bus, session: () => string): Verdict[] | Promise<Verdict[]> {
	const due = verdicts.filter(v => v.bind && !v.quiet), asked = due.filter(v => v.uid);
	if (!due.length) return verdicts;
	const finish = (reports?: Record<string, unknown>) => verdicts.map(v => {
		if (!due.includes(v)) return v;
		const judged = applyPhase(v, v.uid ? reports?.[v.uid] : undefined);
		return judged.phase || !judged.red || !judged.verdicts ? judged : { ...judged, head: headOf(judged.bind!) };
	});
	return asked.length ? askPhase(events, session(), asked.map(v => v.uid!)).then(finish) : finish();
}
