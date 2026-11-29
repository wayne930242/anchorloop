/**
 * The close guard: when a run settles after a file change of this session with no passing run of its anchor since, it adds one
 * line to the session. The line is shown and reaches the model with the next prompt; it never starts a turn.
 *
 * Each change belongs to a scope: the todos in progress when it was made (the anchored ones when some are; a todo bound to a child
 * is the child's work), else the session. A todo's anchor is its own ledger anchor or sb check spec, else the session's: the last
 * labelled check line in the brief (first user message) or the agent's text, or, in a branch without ledger snapshots, a todo
 * call's anchor. Each backticked command must have its latest run (bash, a monitor by exit code, or a todo evidence row naming it)
 * after the scope's last change, and passed. A stated anchor with no command is not judged; a todo anchor that reads as prose asks
 * once for evidence. A change is a successful `write` or `edit` other than a report or plan; prose written after a code change does
 * not move it. A notice holds its scope quiet until a change after a later pass, or a change to that todo's entry; a completed
 * todo is named once at closing, a deleted one never; a waiting todo is not named. All is read from the session branch.
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

export const NOTICE_TYPE = "anchorloop-close-guard";

type Part = { type?: string; text?: string; id?: string; name?: string; arguments?: Record<string, unknown> };
type Message = { role?: string; content?: unknown; toolCallId?: string; isError?: boolean; structuredContent?: { exit_code?: unknown } };
interface LedgerTask { id: number; uid?: string; subject: string; status: string; anchor?: string; evidence?: { ref?: unknown }[]; metadata?: { anchor?: string; waitsOn?: unknown; until?: unknown; herdr?: unknown; sb?: { spec?: { check?: { run?: unknown } } } } }
type Outcome = { monitorId?: unknown; exitCode?: unknown };
type Entry = { type?: string; id?: string; customType?: string; details?: { change?: unknown; scopes?: unknown; evidenceKey?: string; monitorOutcome?: Outcome; notifications?: { monitorOutcome?: Outcome }[] }; data?: { v?: number; tasks?: LedgerTask[] }; message?: Message };

/** Runs of spaces and tabs collapsed, so `pytest  -q` matches `pytest -q`. */
const squeeze = (text: string) => text.replace(/[ \t]+/g, " ").trim();

/** The backticked commands of an anchor, or `bare` itself when it has none and is taken as one command. */
function commandsOf(text: string, bare: boolean): string[] {
	const ticked = [...text.matchAll(/`([^`\n]+)`/g)].map((m) => squeeze(m[1])).filter(Boolean);
	return ticked.length || !bare ? ticked : [squeeze(text)].filter(Boolean);
}

const LABELLED = /^[ \t>*_#-]*(reality anchor|anchor|checks?|gates?|verify|verification|done when|驗證|檢查|驗收)[*_]*\s*[:：][*_]*\s*(.+)$/gim;
/** The anchor in one text: its last labelled check line (bold, list, quote, heading markers allowed); only `Anchor:` may name no command. */
const anchorLine = (text: string) => [...text.matchAll(LABELLED)].filter(m => /anchor/i.test(m[1]) || m[2].includes("`")).at(-1)?.[2];
/** A todo anchor without backticks reads as prose: a capital first letter (not an `ENV=` assignment), a line break, CJK text, or `, ` or `; `. */
const PROSY = /^(?![A-Z][A-Z0-9_]*=)[A-Z]|\n|[,;](?:\s|$)|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}，；。]/u;

const partsOf = (message: Message): Part[] => (Array.isArray(message.content) ? (message.content as Part[]) : []);
const textOf = (message: Message) => typeof message.content === "string" ? message.content : partsOf(message).map(p => p.type === "text" ? p.text ?? "" : "").join("\n");
const PROSE = /\.(?:md|markdown|txt|rst)$/i;
/** The session's repository: the nearest directory up from `cwd` holding `.git`, else `cwd`. */
export function repoRoot(cwd: string): string {
	for (let dir = resolve(cwd); ; dir = dirname(dir)) if (existsSync(join(dir, ".git"))) return dir; else if (dirname(dir) === dir) return resolve(cwd);
}
/** A report or plan: a prose file outside the repository, under `/tmp`, or under a `scratch/`, `tmp/` or `*reviews/` directory of it. */
export function isReport(path: string, cwd: string, root: string): boolean {
	if (!PROSE.test(path)) return false;
	const abs = resolve(cwd, path.replace(/^~(?=\/|$)/, homedir())), inside = relative(root, abs);
	return inside === ".." || inside.startsWith(`..${sep}`) || isAbsolute(inside) || /^\/(?:private\/)?tmp\//.test(abs) || /(?:^|\/)(?:scratch|tmp|[\w.-]*reviews)\//i.test(inside);
}
const ISO = /^\d{4}-\d\d-\d\d(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)?)?$/;
/** An ISO date or date-time on a real calendar day still ahead: the rule of pi-todo-ledger and pi-straw-boss (src/todoledger.ts). */
const ahead = (s: unknown) => typeof s === "string" && ISO.test(s) && new Date(Date.parse(s.slice(0, 10)) || 0).toISOString().startsWith(s.slice(0, 10)) && Date.parse(s) > Date.now();
/** An open todo held up on something (pi-todo-ledger's wait mark): a named party, or an `until` still ahead. */
const waits = ({ status, metadata: m } = {} as LedgerTask) => (status === "pending" || status === "in_progress") && (typeof m?.waitsOn === "string" && !!m.waitsOn.trim() || ahead(m?.until));
/** A todo whose work runs in a child: the ledger bound a child's run to it, or it holds evidence a child reported. */
const childs = (t: LedgerTask) => !!t.metadata?.herdr || !!t.evidence?.some(e => typeof e?.ref === "string" && e.ref.startsWith("child:"));
const filled = (v: unknown): v is string => typeof v === "string" && !!v.trim();
/** A todo's own anchor: its ledger anchor, else its sb check spec. */
function ownAnchor(t: LedgerTask): { text: string; ledger: boolean } | undefined {
	const text = [t.anchor, t.metadata?.anchor].find(filled), run = t.metadata?.sb?.spec?.check?.run;
	return text ? { text, ledger: true } : filled(run) ? { text: run, ledger: false } : undefined;
}

export interface Verdict {
	key: string; // `#<id>` for a todo, `session` for changes made with no todo in progress
	task?: number;
	change: string; // the id of the entry that recorded the scope's last change
	seq: number;
	anchor?: string[]; // `[]` for an anchor with no command, `undefined` when none was stated
	prose?: boolean; // the todo's own anchor reads as prose, so only evidence meets it
	missing: string[]; // anchor commands whose latest run is before the last change or failed
	red: boolean;
	quiet: boolean; // noticed since the scope last re-armed, or the scope's work waits
	handoff?: string; // the evidence-handoff key, when every anchor command ran as written and passed
}

/** Reads the branch in order and judges each scope that holds a change of this session. */
export function read(branch: readonly Entry[], cwd = process.cwd(), root = repoRoot(cwd)): Verdict[] {
	const snapshot = (e: Entry) => e.type === "custom" && e.customType === "todo/v1" && e.data?.v === 1 && Array.isArray(e.data.tasks);
	const ledger = branch.some(snapshot);
	const calls = new Map<string, Part>(), monitors = new Map<string, string>();
	const runs: { seq: number; command: string; ok: boolean }[] = [];
	const rows: { seq: number; command: string; ok: boolean; task?: number }[] = [];
	const scopes = new Map<string, { task?: number; changes: { seq: number; id: string; code: boolean }[]; notice: number }>();
	const touched = new Map<number, number>(), closed = new Map<number, number>(), reminded = new Set<string>();
	let tasks: LedgerTask[] = [], anchor: string[] | undefined, briefed = false, legacy = -1, lastClose = -1;
	branch.forEach((entry, seq) => {
		const d = entry.details;
		if (entry.customType === NOTICE_TYPE && d?.evidenceKey) reminded.add(d.evidenceKey);
		if (entry.type === "custom_message" && entry.customType === NOTICE_TYPE && typeof d?.change === "string") {
			if (!Array.isArray(d.scopes)) legacy = seq; // a notice from before scopes quiets every scope it saw
			else for (const key of d.scopes) { const s = scopes.get(String(key)); if (s) s.notice = seq; }
		}
		if (entry.type === "custom_message" && entry.customType === "pi-loop-monitor") for (const out of [d?.monitorOutcome, ...(d?.notifications ?? []).map(n => n?.monitorOutcome)]) {
			const command = monitors.get(String(out?.monitorId));
			if (command && typeof out?.exitCode === "number") runs.push({ seq, command, ok: out.exitCode === 0 });
		}
		if (snapshot(entry)) {
			const before = new Map(tasks.map(t => [t?.id, t]));
			tasks = entry.data!.tasks!;
			for (const t of tasks) {
				const p = before.get(t?.id);
				if (t?.status === "completed" && p && p.status !== "completed") lastClose = seq;
				if (!t || !scopes.has(`#${t.id}`) || JSON.stringify(p) === JSON.stringify(t)) continue; // only todos holding a change are followed
				if (p?.uid !== t.uid) scopes.delete(`#${t.id}`); // an id reused after a clear is another todo
				touched.set(t.id, seq);
				if (t.status !== "completed") closed.delete(t.id);
				else if (p?.status !== "completed") closed.set(t.id, seq);
			}
			for (const [key, s] of scopes) if (s.task !== undefined && !tasks.some(t => t?.id === s.task && t.status !== "deleted")) scopes.delete(key);
		}
		const message = entry.message;
		if (entry.type !== "message" || !message) return;
		if (message.role === "user" && !briefed) {
			const line = anchorLine(textOf(message)); // the brief's anchor is the worker's anchor until the agent states one
			if (line !== undefined) anchor = commandsOf(line, false);
			briefed = true;
		} else if (message.role === "assistant") {
			for (const part of partsOf(message)) {
				if (part.type === "text" && part.text) {
					const line = anchorLine(part.text);
					if (line !== undefined) anchor = commandsOf(line, false);
				} else if (part.type === "toolCall" && part.id) {
					calls.set(part.id, part);
					// Without the ledger no todo holds an anchor, so a todo call's anchor is the session's.
					if (part.name === "todo" && part.arguments && !ledger) for (const item of [part.arguments, ...(Array.isArray(part.arguments.tasks) ? part.arguments.tasks : [])]) {
						const value = [item?.anchor, item?.metadata?.anchor].find(filled) ?? item?.metadata?.sb?.spec?.check?.run;
						if (filled(value)) anchor = commandsOf(value, true);
					}
				}
			}
		} else if (message.role === "toolResult" && message.toolCallId) {
			const part = calls.get(message.toolCallId);
			if (!part) return;
			const code = message.structuredContent?.exit_code;
			const ok = typeof code === "number" ? code === 0 : message.isError !== true;
			const args = part.arguments;
			const path = String(args?.path ?? "");
			if ((part.name === "write" || part.name === "edit") && ok && !isReport(path, cwd, root)) {
				const doing = tasks.filter(t => t?.status === "in_progress" && !childs(t)), anchored = doing.filter(ownAnchor);
				for (const t of [...(anchored.length ? anchored : doing), ...(doing.length ? [] : [undefined])]) {
					const key = t ? `#${t.id}` : "session";
					const s = scopes.get(key) ?? { task: t?.id, changes: [], notice: -1 };
					s.changes.push({ seq, id: entry.id ?? `#${seq}`, code: !PROSE.test(path) });
					scopes.set(key, s);
				}
			} else if (part.name === "bash" && typeof args?.command === "string") {
				runs.push({ seq, command: squeeze(args.command), ok });
			} else if (part.name === "MonitorCreate" && typeof args?.command === "string" && ok) {
				const id = /Monitor #(\w+) started/.exec(textOf(message))?.[1];
				if (id) monitors.set(id, squeeze(args.command));
			} else if (part.name === "todo" && ok) for (const item of [args, ...(Array.isArray(args?.tasks) ? args.tasks : [])]) {
				const task = [item?.id, args?.id].find(Number.isSafeInteger) as number | undefined;
				for (const e of Array.isArray(item?.evidence) ? item.evidence : []) if (e?.result === "pass" || e?.result === "fail") {
					rows.push({ seq, command: squeeze(String(e.command ?? "")), ok: e.result === "pass", task });
				}
			}
		}
	});
	const doing = tasks.filter(t => t?.status === "in_progress");
	return [...scopes].map(([key, s]) => {
		const task = s.task === undefined ? undefined : tasks.find(t => t?.id === s.task);
		const last = s.changes.findLast(c => c.code) ?? s.changes.at(-1)!;
		const own = task && ownAnchor(task);
		const prose = !!own && !own.text.includes("`") && PROSY.test(own.text.trim());
		const commands = own ? (prose ? [] : commandsOf(own.text, true)) : anchor;
		const mine = rows.filter(r => !task || r.task === task.id); // a todo counts the evidence recorded on it; the session counts all
		const missing: string[] = [], runIds: number[] = [];
		let passed = -1; // the last passing run or evidence row the scope counts
		for (const command of commands ?? []) {
			const latest = runs.filter(run => run.command.includes(command)).at(-1);
			// A containing shell command can quote the check or swallow its failure; only hand off identifiable invocations.
			const invocation = latest?.command.replace(/^cd [\w./-]+ && /, "");
			if (latest && [latest.command, invocation, invocation?.replace(/^uv run /, "")].includes(command)) runIds.push(latest.seq);
			const noted = mine.filter(e => e.command.includes(command)).at(-1); // a later run or evidence row replaces an earlier one
			const run = noted && (!latest || noted.seq > latest.seq) ? noted : latest;
			if (!run || run.seq < last.seq || !run.ok) missing.push(command);
			passed = Math.max(passed, ...runs.filter(r => r.ok && r.command.includes(command)).map(r => r.seq));
		}
		const evidence = mine.at(-1), evidenced = !!evidence && evidence.seq > last.seq && evidence.ok;
		passed = Math.max(passed, ...mine.filter(r => r.ok).map(r => r.seq));
		const red = prose || commands === undefined ? !evidenced : missing.length > 0;
		// The first change of the stretch no pass covers; without the ledger, as in 3.6.0, one line holds for the rest of the session.
		const start = ledger ? (s.changes.find(c => c.seq > passed) ?? s.changes[0]).seq : -1;
		const notice = Math.max(s.notice, legacy);
		const quiet = !task ? notice > start || lastClose < last.seq && doing.length > 0 && doing.every(waits)
			: prose ? notice > start || waits(task)
			: task.status === "completed" ? notice > (closed.get(task.id) ?? -1)
			: notice > Math.max(start, touched.get(task.id) ?? -1) || waits(task);
		const handoffKey = JSON.stringify([task?.id, last.id, runIds]);
		const handoff = own?.ledger && !prose && commands?.length && !red && runIds.length === commands.length
			&& Math.min(...runIds) > (mine.at(-1)?.seq ?? -1) && !reminded.has(handoffKey) ? handoffKey : undefined;
		return { key, task: task?.id, change: last.id, seq: last.seq, anchor: commands, prose, missing, red, quiet, handoff };
	});
}

/** The one-line notice for the scopes still due, and the scopes it covers, or `undefined` when the run may close as it stands. */
export function notice(verdicts: readonly Verdict[]): { line: string; scopes: string[]; change: string } | undefined {
	const due = verdicts.filter(v => v.red && !v.quiet).sort((a, b) => b.seq - a.seq);
	const [top, ...rest] = due;
	if (!top) return undefined;
	const named = top.missing.map(command => `\`${command}\``).join(", ");
	let line = top.prose ? `anchorloop: the anchor of #${top.task} names no command; once it is met, record evidence for #${top.task} with todo update.`
		: !top.anchor ? `anchorloop: files changed${top.task === undefined ? "" : ` under #${top.task}`}, but no \`Anchor: <check>\` line was stated; state the check and show it passing.`
		: `anchorloop: no passing run of ${named.length > 120 ? `${named.slice(0, 117)}...` : named} after the last change${top.task === undefined ? "" : ` under #${top.task}`}.`;
	if (rest.length) line += ` Also: ${rest.map(v => v.task === undefined ? "changes outside a todo" : `#${v.task}`).join(", ")}.`;
	return { line: line.length > 200 ? `${line.slice(0, 197)}...` : line, scopes: due.map(v => v.key), change: top.change };
}

export default function closeGuard(pi: ExtensionAPI) {
	pi.on("agent_before_settle", (event, ctx) => {
		const verdicts = read(ctx.sessionManager.getBranch() as Entry[], ctx.cwd);
		const ledger = pi.getAllTools().some(t => t.name === "todo" && t.parameters.properties?.evidence);
		const handoff = ledger ? verdicts.filter(v => v.handoff).sort((a, b) => b.seq - a.seq)[0] : undefined;
		const due = handoff ? undefined : notice(verdicts);
		const line = handoff ? `anchorloop: use todo update on #${handoff.task} to append each unrecorded passing run to evidence: {command, result:"pass"} and include sha when known.` : due?.line;
		if (!line) return undefined;
		const entry = { type: "custom_message" as const, customType: NOTICE_TYPE, content: line, display: true, details: handoff ? { evidenceKey: handoff.handoff } : { change: due!.change, scopes: due!.scopes } };
		return { entries: [...event.entries, entry] };
	});
}
