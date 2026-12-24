/**
 * The close guard's rules (pi/close-guard.ts): how an anchor's text becomes commands, which todo a change belongs to, which paths
 * are reports rather than changes, when a todo waits, how a scope's checks stand against its last change, and the notice's words.
 * `repoRoot`,
 * `readsAsProse` and `loopSkill` read the filesystem, `isReport` and `absolute` the home directory, `waits` the clock; the rest are pure.
 */
import { existsSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export interface LedgerTask { id: number; uid?: string; subject: string; status: string; owner?: string; anchor?: string; check?: Check; handedOver?: unknown; evidence?: { ref?: unknown }[]; metadata?: { anchor?: string; waitsOn?: unknown; until?: unknown; herdr?: unknown; boundBranch?: { repo?: unknown; ref?: unknown }; sb?: { spec?: { check?: { run?: unknown } } } } }
/** A todo's check (pi-todo-ledger CONTRACT.md, "Task check"): witnessed `commands`, `verdicts` closed by a recorded verdict, or a `runner`'s. */
export interface Check { commands?: unknown; verdicts?: { kind?: unknown; text?: unknown }[]; recorded?: { kind?: unknown; text?: unknown; result?: unknown }[]; runner?: unknown }
/** A run of a command, or an evidence row (with the todo it was recorded on, and whether a child reported it), at its position on the branch. */
export interface Run { seq: number; command: string; ok: boolean; task?: number; child?: boolean }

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

const BUILTINS = new Set(["cd", "test", "[", ".", "source", "export", "set", "env", "exec", "eval", "time", "command", "echo", "printf", "true", "false", "pushd"]);
/** Whether a word runs as a command: a shell builtin, or an executable file in a directory of `path`. */
function runnable(word: string, path: string): boolean {
	if (BUILTINS.has(word)) return true;
	return path.split(":").some(dir => { try { const st = statSync(join(dir, word)); return !!dir && st.isFile() && (st.mode & 0o111) !== 0; } catch { return false; } });
}
/** Signs of prose, outside quotes: a capitalized first word before a plain lowercase word, CJK text, or a `, ` separator. */
const PROSY = /^[A-Z][\w-]*\s+[a-z]+(?=\s|$|[,;:]|\.(?:\s|$))|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]|,\s/u;
/**
 * A todo anchor without backticks reads as prose only when its first word does not run and the text shows a sign of prose. A word
 * runs when it is a path (`./x`, `~/x`, `dir/x`), an `ENV=` assignment, a PowerShell `Verb-Noun` cmdlet, a shell builtin, or an
 * executable on `path` (PATH, and the guard adds the repository's `.venv/bin` and `node_modules/.bin`). Anything else, such as
 * `pytest -q tests/x.py` on a machine without pytest, counts as a command, which no stray evidence row can meet.
 */
export function readsAsProse(text: string, path = process.env.PATH ?? ""): boolean {
	if (text.includes("`")) return false;
	const trimmed = text.trim(), word = trimmed.split(/\s+/)[0].replace(/[;&|]+$/, "");
	const runs = /[/~]/.test(word) || word.startsWith(".") || /^[A-Za-z_]\w*=/.test(word) || /^[A-Z][a-z]+-[A-Z]\w+$/.test(word) || runnable(word, path);
	return !runs && PROSY.test(trimmed.replace(/'[^']*'|"[^"]*"/g, "''"));
}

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
			.map((e: any) => ({ seq, command: squeeze(String(e.command ?? "")), ok: e.result === "pass", task, child: typeof e.ref === "string" && e.ref.startsWith("child:") }));
	});
}

/** How many of a check's verdicts lack a passing latest record (matched by kind and text). */
const openVerdicts = (c: Check) => (Array.isArray(c.verdicts) ? c.verdicts : []).filter(v =>
	(Array.isArray(c.recorded) ? c.recorded : []).findLast(r => r?.kind === v?.kind && r?.text === v?.text)?.result !== "pass").length;

/**
 * A todo's own anchor, as commands, or as prose that only evidence meets; `ledger` when it is the ledger's anchor, not a check spec.
 * A todo with a `check` is read from it alone: its `commands` (never `setup`), else, for a verdict-only or a runner's check, `verdicts`,
 * the count of its verdicts not yet recorded as passing, since no run of the agent's meets them.
 */
export function todoAnchor(t: LedgerTask, path?: string): { text: string; commands: string[]; prose: boolean; ledger: boolean; verdicts?: number } | undefined {
	const check = t.check && typeof t.check === "object" ? t.check : undefined;
	if (check) {
		const commands = filled(check.runner) ? [] : (Array.isArray(check.commands) ? check.commands : []).filter(filled).map(squeeze);
		const text = filled(t.anchor) ? squeeze(t.anchor) : commands.length ? commands.map(c => `\`${c}\``).join(" · ") : filled(check.runner) ? `run by ${check.runner}` : "verdicts";
		return { text, commands, prose: false, ledger: true, ...(commands.length ? {} : { verdicts: openVerdicts(check) }) };
	}
	const text = [t.anchor, t.metadata?.anchor].find(filled), run = t.metadata?.sb?.spec?.check?.run;
	const own = text ?? (filled(run) ? run : undefined);
	if (own === undefined) return undefined;
	const prose = readsAsProse(own, path);
	return { text: squeeze(own), commands: prose ? [] : commandsOf(own, true), prose, ledger: !!text };
}

/** A todo bound to a branch, whose runs the ledger witnesses itself (CONTRACT.md, "Witnessed runs"), so no evidence is written by hand. */
export const bound = (t: LedgerTask) => filled(t.metadata?.boundBranch?.ref);
/** The binding of a bound todo with a check, which the ledger judges and whose verdicts name the head they judged. */
export const binding = (t: LedgerTask) => bound(t) && t.check && typeof t.check === "object"
	? { repo: String(t.metadata?.boundBranch?.repo ?? ""), ref: String(t.metadata?.boundBranch?.ref) } : undefined;

/** A todo whose work runs in a child: the ledger bound a child's run to it (`metadata.herdr`) and its owner is still that child. */
export const childOwned = (t: LedgerTask) => { const name = (t.metadata?.herdr as { name?: unknown } | undefined)?.name; return filled(name) && t.owner === name; };

/** The todos a change made now belongs to: those in progress and not a child's, only the anchored ones when some are; `[undefined]` is the session. */
export function changeScopes(tasks: readonly LedgerTask[]): (number | undefined)[] {
	const doing = tasks.filter(t => t?.status === "in_progress" && !childOwned(t)), anchored = doing.filter(t => todoAnchor(t));
	return doing.length ? (anchored.length ? anchored : doing).map(t => t.id) : [undefined];
}

/**
 * A todo the ledger's hand-over event closed (CONTRACT.md, "Hand a todo over"): a train holds its check now. The event closes a todo that
 * was open here (`p`, its entry before), and later writes keep it (`held`). An import can bring the field in, so one under way proves nothing.
 */
export const handedOver = (t: LedgerTask | undefined, p: LedgerTask | undefined, held: boolean, importing: boolean) =>
	t?.status === "completed" && !!t.handedOver && filled(t.uid) && p?.uid === t.uid && (held || !importing && p.status !== "completed");

const ISO = /^\d{4}-\d\d-\d\d(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)?)?$/;
/** An ISO date or date-time on a real calendar day still ahead: the rule of pi-todo-ledger and pi-straw-boss (src/todoledger.ts). */
const ahead = (s: unknown) => typeof s === "string" && ISO.test(s) && new Date(Date.parse(s.slice(0, 10)) || 0).toISOString().startsWith(s.slice(0, 10)) && Date.parse(s) > Date.now();
/** An open todo held up on something (pi-todo-ledger's wait mark): a named party, or an `until` still ahead. */
export const waits = ({ status, metadata: m } = {} as LedgerTask) => (status === "pending" || status === "in_progress") && (typeof m?.waitsOn === "string" && !!m.waitsOn.trim() || ahead(m?.until));

/** This package's skill names, read once from its `skills/` directory. */
let skills: Set<string> | undefined;
/** A path to the `SKILL.md` of one of this package's skills, wherever it is installed: reading one starts the loop. */
export function loopSkill(path: string): boolean {
	const name = /(?:^|[\\/])([\w-]+)[\\/]SKILL\.md$/.exec(path)?.[1];
	if (!name) return false;
	try { skills ??= new Set(readdirSync(fileURLToPath(new URL("../../skills/", import.meta.url)))); } catch { skills = new Set(["anchorloop"]); }
	return skills.has(name);
}

export const isProse = (path: string) => /\.(?:md|markdown|txt|rst)$/i.test(path);
/** PATH with the repository's own tool directories, where `uv run` and `npx` find their commands. */
export const toolPath = (root: string) => [process.env.PATH ?? "", join(root, ".venv", "bin"), join(root, "node_modules", ".bin")].join(":");
/** The session's repository: the nearest directory up from `cwd` holding `.git`, else `cwd`. */
export function repoRoot(cwd: string): string {
	for (let dir = resolve(cwd); ; dir = dirname(dir)) if (existsSync(join(dir, ".git"))) return dir; else if (dirname(dir) === dir) return resolve(cwd);
}
/** A tool's path as an absolute one, `~` read as the home directory. */
export const absolute = (path: string, cwd: string) => resolve(cwd, path.replace(/^~(?=\/|$)/, homedir()));
/** A report or plan: a prose file outside the repository, or under a `scratch/`, `tmp/` or `*reviews/` directory of it. */
export function isReport(path: string, cwd: string, root: string): boolean {
	if (!isProse(path)) return false;
	const abs = absolute(path, cwd), inside = relative(root, abs);
	return inside === ".." || inside.startsWith(`..${sep}`) || isAbsolute(inside) || /(?:^|\/)(?:scratch|tmp|[\w.-]*reviews)\//i.test(inside);
}

/**
 * How each command stands after the change at `after`: missing when its latest run or evidence row (the later wins) came before it
 * or failed; `runIds` holds the latest runs that invoke a command as written.
 */
export function judge(commands: readonly string[], runs: readonly Run[], rows: readonly Run[], after: number) {
	const missing: string[] = [], runIds: number[] = [];
	for (const command of commands) {
		const latest = runs.filter(run => run.command.includes(command)).at(-1);
		// A containing shell command can quote the check or swallow its failure; only hand off identifiable invocations.
		const invocation = latest?.command.replace(/^cd [\w./-]+ && /, "");
		if (latest && [latest.command, invocation, invocation?.replace(/^uv run /, "")].includes(command)) runIds.push(latest.seq);
		const noted = rows.filter(e => e.command.includes(command)).at(-1);
		const run = noted && (!latest || noted.seq > latest.seq) ? noted : latest;
		if (!run || run.seq < after || !run.ok) missing.push(command);
	}
	return { missing, runIds };
}

/** What the guard reads of one scope: a todo, or the session's changes outside any todo. */
export interface Verdict {
	key: string; // `#<id>` for a todo, `session` for changes made with no todo in progress; judged only once the loop started
	task?: number;
	uid?: string;
	bind?: { repo: string; ref: string }; // a branch-bound todo with a check, which the ledger judges (support/ledger-phase.ts)
	paths?: string[]; // the absolute paths of the scope's changes
	phase?: Lacks; // what the ledger found its check lacking, when it answered
	head?: string; // the bound branch's head, read when the ledger did not answer
	uncommitted?: boolean; // the ledger would complete it, but a change of the scope is not committed
	change: string; // the id of the entry that recorded the scope's last change
	seq: number;
	anchor?: string[]; // `[]` for an anchor with no command, `undefined` when none was stated
	prose?: boolean; // the todo's own anchor reads as prose, so only evidence meets it
	verdicts?: number; // a check judged by its verdicts: how many are not recorded as passing
	missing: string[]; // anchor commands whose latest run is before the last change or failed
	red: boolean;
	quiet: boolean; // noticed since the scope last re-armed, or the scope's work waits
	handoff?: string; // the evidence-handoff key, when every anchor command ran as written and passed
}

/** What a bound check lacks, as the ledger's `todo:phase` reports it: commands, `new` commands, verdict indexes, a runner's outcome. */
export interface Lacks { commands: string[]; red: string[]; verdicts: number[]; runner?: string; head?: string; reason?: string }

export const trim = (line: string) => line.length > 200 ? `${line.slice(0, 197)}...` : line;
const ticked = (commands: readonly string[], max: number) => { const s = commands.map(c => `\`${c}\``).join(", "); return s.length > max ? `${s.slice(0, Math.max(0, max - 3))}...` : s; };
const verdictCall = (task: number | undefined, bind: unknown, head?: string) => `todo update { id: ${task}, verdict: { index, who, result${bind ? head ? `, head: "${head}"` : ", head" : ""} } }`;

/** The line for a bound todo the ledger would not complete: each thing its check lacks, lists cut to `max`, else the ledger's reason. */
function lacking(task: number | undefined, p: Lacks, max: number): string {
	const s = p.verdicts.length === 1 ? "" : "s";
	const parts = [p.verdicts.length && `verdict${s} ${p.verdicts.join(", ")}, record by ${verdictCall(task, true, p.head)}`, p.runner && `${p.runner}'s passed outcome on the head`,
		p.commands.length && `witnessed runs on the head of ${ticked(p.commands, max)}`, p.red.length && `a witnessed failing run of new ${ticked(p.red, max)}`].filter(Boolean);
	return parts.length ? `anchorloop: #${task} lacks: ${parts.join("; ")}.` : `anchorloop: #${task} cannot complete: ${squeeze((p.reason ?? "the ledger refused it").replace(/\s+/g, " ")).slice(0, max)}.`;
}

/** The one-line notice for the scopes still due, and the scopes it covers, or `undefined` when the run may close as it stands. */
export function notice(verdicts: readonly Verdict[]): { line: string; scopes: string[]; names: string; change: string } | undefined {
	const due = verdicts.filter(v => v.red && !v.quiet).sort((a, b) => b.seq - a.seq);
	const [top, ...rest] = due;
	if (!top) return undefined;
	const v = top.verdicts, s = v === 1 ? "" : "s", under = top.task === undefined ? "" : ` under #${top.task}`;
	const body = (max: number) => top.phase ? lacking(top.task, top.phase, max)
		: v ? `anchorloop: ${v} verdict${s} of #${top.task}'s check not recorded as passing; once met, record each with ${verdictCall(top.task, top.bind, top.head)}.`
		: top.prose ? `anchorloop: the anchor of #${top.task} names no command; once it is met, record evidence for #${top.task} with todo update.`
		: !top.anchor ? `anchorloop: files changed${under}, but no \`Anchor: <check>\` line was stated; state the check and show it passing.`
		: `anchorloop: no passing run of ${ticked(top.missing, max)} after the last change${under}${top.uncommitted ? "; commit the change and run it on the new head" : ""}.`;
	const name = (v: Verdict) => v.task === undefined ? "changes outside a todo" : `#${v.task}`;
	const also = rest.length ? ` Also: ${rest.map(name).join(", ")}.` : "";
	// Command lists give way first, so the head a verdict names and the `Also:` list stay whole.
	let max = 120, line = body(max) + also;
	while (line.length > 200 && max > 3) max = Math.max(3, max - (line.length - 200)), line = body(max) + also;
	return { line: trim(line), scopes: due.map(v => v.key), names: due.map(name).join(", "), change: top.change };
}

export const NOTICE_TYPE = "anchorloop-close-guard";
/** The entry a settle adds, `ledger` when a todo tool takes evidence: the latest evidence handoff, else the notice of the scopes due. */
export function closing(judged: readonly Verdict[], ledger: boolean) {
	const handoff = ledger ? judged.filter(v => v.handoff).sort((a, b) => b.seq - a.seq)[0] : undefined;
	const due = notice(judged); // a handoff line names the scopes still due after `Also:`
	const line = handoff ? trim(`anchorloop: use todo update on #${handoff.task} to append each unrecorded passing run to evidence: {command, result:"pass"} and include sha when known.${due ? ` Also: ${due.names}.` : ""}`) : due?.line;
	if (!line) return undefined;
	const named = due ? { change: due.change, scopes: due.scopes } : {};
	return { type: "custom_message" as const, customType: NOTICE_TYPE, content: line, display: true, details: handoff ? { evidenceKey: handoff.handoff, ...named } : named };
}
