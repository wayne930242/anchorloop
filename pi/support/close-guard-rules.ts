/**
 * The close guard's pure rules (pi/close-guard.ts): how an anchor's text becomes commands, which todo a change belongs to, which
 * paths are reports rather than changes, when a todo waits, and how a scope's checks stand against its last change.
 */
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

export interface LedgerTask { id: number; uid?: string; subject: string; status: string; anchor?: string; evidence?: { ref?: unknown }[]; metadata?: { anchor?: string; waitsOn?: unknown; until?: unknown; herdr?: unknown; sb?: { spec?: { check?: { run?: unknown } } } } }
/** A run of a command, or an evidence row (with the todo it was recorded on), at its position on the branch. */
export interface Run { seq: number; command: string; ok: boolean; task?: number }

/** Runs of spaces and tabs collapsed, so `pytest  -q` matches `pytest -q`. */
export const squeeze = (text: string) => text.replace(/[ \t]+/g, " ").trim();
const filled = (v: unknown): v is string => typeof v === "string" && !!v.trim();

/** The backticked commands of an anchor, or `bare` itself when it has none and is taken as one command. */
export function commandsOf(text: string, bare: boolean): string[] {
	const ticked = [...text.matchAll(/`([^`\n]+)`/g)].map((m) => squeeze(m[1])).filter(Boolean);
	return ticked.length || !bare ? ticked : [squeeze(text)].filter(Boolean);
}

const LABELLED = /^[ \t>*_#-]*(reality anchor|anchor|checks?|gates?|verify|verification|done when|驗證|檢查|驗收)[*_]*\s*[:：][*_]*\s*(.+)$/gim;
/** The anchor in one text: its last labelled check line (bold, list, quote, heading markers allowed); only `Anchor:` may name no command. */
export const anchorLine = (text: string) => [...text.matchAll(LABELLED)].filter(m => /anchor/i.test(m[1]) || m[2].includes("`")).at(-1)?.[2];

/** A todo anchor without backticks reads as prose: a capital first letter (not an `ENV=` assignment), a line break, CJK text, or `, ` or `; `. */
const PROSY = /^(?![A-Z][A-Z0-9_]*=)[A-Z]|\n|[,;](?:\s|$)|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}，；。]/u;
export const readsAsProse = (text: string) => !text.includes("`") && PROSY.test(text.trim());

/** The anchor a `todo` call names: the call, then each `tasks[]` item, each taking `anchor`, `metadata.anchor`, else a check spec's `run`. */
export function callAnchor(args: Record<string, unknown>): string | undefined {
	let found: string | undefined;
	for (const item of [args, ...(Array.isArray(args.tasks) ? args.tasks : [])] as Partial<LedgerTask>[]) {
		const value = [item?.anchor, item?.metadata?.anchor].find(filled) ?? item?.metadata?.sb?.spec?.check?.run;
		if (filled(value)) found = value;
	}
	return found;
}

/** The `pass` and `fail` evidence rows a `todo` call records, each with the todo it names. */
export function evidenceRows(args: Record<string, unknown>, seq: number): Run[] {
	return [args, ...(Array.isArray(args.tasks) ? args.tasks : [])].flatMap((item: any) => {
		const task = [item?.id, args.id].find(Number.isSafeInteger) as number | undefined;
		return (Array.isArray(item?.evidence) ? item.evidence : []).filter((e: any) => e?.result === "pass" || e?.result === "fail")
			.map((e: any) => ({ seq, command: squeeze(String(e.command ?? "")), ok: e.result === "pass", task }));
	});
}

/** A todo's own anchor, as commands, or as prose that only evidence meets; `ledger` when it is the ledger's anchor, not a check spec. */
export function todoAnchor(t: LedgerTask): { commands: string[]; prose: boolean; ledger: boolean } | undefined {
	const text = [t.anchor, t.metadata?.anchor].find(filled), run = t.metadata?.sb?.spec?.check?.run;
	const own = text ?? (filled(run) ? run : undefined);
	if (own === undefined) return undefined;
	const prose = readsAsProse(own);
	return { commands: prose ? [] : commandsOf(own, true), prose, ledger: !!text };
}

/** A todo whose work runs in a child: the ledger bound a child's run to it, or it holds evidence a child reported. */
export const childOwned = (t: LedgerTask) => !!t.metadata?.herdr || !!t.evidence?.some(e => typeof e?.ref === "string" && e.ref.startsWith("child:"));

/** The todos a change made now belongs to: those in progress and not a child's, only the anchored ones when some are; `[undefined]` is the session. */
export function changeScopes(tasks: readonly LedgerTask[]): (number | undefined)[] {
	const doing = tasks.filter(t => t?.status === "in_progress" && !childOwned(t)), anchored = doing.filter(t => todoAnchor(t));
	return doing.length ? (anchored.length ? anchored : doing).map(t => t.id) : [undefined];
}

const ISO = /^\d{4}-\d\d-\d\d(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)?)?$/;
/** An ISO date or date-time on a real calendar day still ahead: the rule of pi-todo-ledger and pi-straw-boss (src/todoledger.ts). */
const ahead = (s: unknown) => typeof s === "string" && ISO.test(s) && new Date(Date.parse(s.slice(0, 10)) || 0).toISOString().startsWith(s.slice(0, 10)) && Date.parse(s) > Date.now();
/** An open todo held up on something (pi-todo-ledger's wait mark): a named party, or an `until` still ahead. */
export const waits = ({ status, metadata: m } = {} as LedgerTask) => (status === "pending" || status === "in_progress") && (typeof m?.waitsOn === "string" && !!m.waitsOn.trim() || ahead(m?.until));

export const isProse = (path: string) => /\.(?:md|markdown|txt|rst)$/i.test(path);
/** The session's repository: the nearest directory up from `cwd` holding `.git`, else `cwd`. */
export function repoRoot(cwd: string): string {
	for (let dir = resolve(cwd); ; dir = dirname(dir)) if (existsSync(join(dir, ".git"))) return dir; else if (dirname(dir) === dir) return resolve(cwd);
}
/** A report or plan: a prose file outside the repository, under `/tmp`, or under a `scratch/`, `tmp/` or `*reviews/` directory of it. */
export function isReport(path: string, cwd: string, root: string): boolean {
	if (!isProse(path)) return false;
	const abs = resolve(cwd, path.replace(/^~(?=\/|$)/, homedir())), inside = relative(root, abs);
	return inside === ".." || inside.startsWith(`..${sep}`) || isAbsolute(inside) || /^\/(?:private\/)?tmp\//.test(abs) || /(?:^|\/)(?:scratch|tmp|[\w.-]*reviews)\//i.test(inside);
}

/**
 * How each command stands after the change at `after`: missing when its latest run or evidence row (the later wins) came before it
 * or failed; `runIds` holds the latest runs that invoke a command as written, and `passed` the last passing run or row that counts.
 */
export function judge(commands: readonly string[], runs: readonly Run[], rows: readonly Run[], after: number) {
	const missing: string[] = [], runIds: number[] = [];
	let passed = Math.max(-1, ...rows.filter(r => r.ok).map(r => r.seq));
	for (const command of commands) {
		const latest = runs.filter(run => run.command.includes(command)).at(-1);
		// A containing shell command can quote the check or swallow its failure; only hand off identifiable invocations.
		const invocation = latest?.command.replace(/^cd [\w./-]+ && /, "");
		if (latest && [latest.command, invocation, invocation?.replace(/^uv run /, "")].includes(command)) runIds.push(latest.seq);
		const noted = rows.filter(e => e.command.includes(command)).at(-1);
		const run = noted && (!latest || noted.seq > latest.seq) ? noted : latest;
		if (!run || run.seq < after || !run.ok) missing.push(command);
		passed = Math.max(passed, ...runs.filter(r => r.ok && r.command.includes(command)).map(r => r.seq));
	}
	return { missing, runIds, passed };
}
