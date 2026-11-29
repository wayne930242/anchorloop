/**
 * The close guard: when a run settles after a file change of this session with no passing run of its anchor since, it adds one
 * line to the session. The line is shown and reaches the model with the next prompt; it never starts a turn.
 *
 * Each change belongs to the todos in progress when it was made, else the session (support/close-guard-rules.ts). A todo is judged
 * by its own anchor, else the session's: the last labelled check line in the brief or the agent's text, or, without ledger
 * snapshots, a todo call's anchor. Each command needs its latest run or evidence row after the scope's last change, passing.
 * A notice holds its scope quiet until a change after a later pass, or a change to that todo's entry; a completed todo is named
 * once at closing, a deleted one never; a waiting todo is not named. All is read from the session branch.
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { anchorLine, callAnchor, changeScopes, commandsOf, evidenceRows, isProse, isReport, judge, type LedgerTask, repoRoot, type Run, squeeze, todoAnchor, waits } from "./support/close-guard-rules.ts";

export const NOTICE_TYPE = "anchorloop-close-guard";

type Part = { type?: string; text?: string; id?: string; name?: string; arguments?: Record<string, unknown> };
type Message = { role?: string; content?: unknown; toolCallId?: string; isError?: boolean; structuredContent?: { exit_code?: unknown } };
type Outcome = { monitorId?: unknown; exitCode?: unknown };
type Entry = { type?: string; id?: string; customType?: string; details?: { change?: unknown; scopes?: unknown; evidenceKey?: string; monitorOutcome?: Outcome; notifications?: { monitorOutcome?: Outcome }[] }; data?: { v?: number; tasks?: LedgerTask[] }; message?: Message };

const partsOf = (message: Message): Part[] => (Array.isArray(message.content) ? (message.content as Part[]) : []);
const textOf = (message: Message) => typeof message.content === "string" ? message.content : partsOf(message).map(p => p.type === "text" ? p.text ?? "" : "").join("\n");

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
	const runs: Run[] = [], rows: Run[] = [];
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
					const value = part.name === "todo" && part.arguments && !ledger ? callAnchor(part.arguments) : undefined;
					if (value) anchor = commandsOf(value, true);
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
				for (const task of changeScopes(tasks)) {
					const key = task === undefined ? "session" : `#${task}`;
					const s = scopes.get(key) ?? { task, changes: [], notice: -1 };
					s.changes.push({ seq, id: entry.id ?? `#${seq}`, code: !isProse(path) });
					scopes.set(key, s);
				}
			} else if (part.name === "bash" && typeof args?.command === "string") {
				runs.push({ seq, command: squeeze(args.command), ok });
			} else if (part.name === "MonitorCreate" && typeof args?.command === "string" && ok) {
				const id = /Monitor #(\w+) started/.exec(textOf(message))?.[1];
				if (id) monitors.set(id, squeeze(args.command));
			} else if (part.name === "todo" && ok && args) rows.push(...evidenceRows(args, seq));
		}
	});
	const doing = tasks.filter(t => t?.status === "in_progress");
	return [...scopes].map(([key, s]) => {
		const task = s.task === undefined ? undefined : tasks.find(t => t?.id === s.task);
		const last = s.changes.findLast(c => c.code) ?? s.changes.at(-1)!;
		const own = task && todoAnchor(task), prose = !!own?.prose, commands = own ? own.commands : anchor;
		const mine = rows.filter(r => !task || r.task === task.id); // a todo counts the evidence recorded on it; the session counts all
		const { missing, runIds, passed } = judge(commands ?? [], runs, mine, last.seq);
		const evidence = mine.at(-1), evidenced = !!evidence && evidence.seq > last.seq && evidence.ok;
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
