/**
 * The close guard: when a run settles after a file change of this session with no passing run of its anchor since, it adds one
 * line to the session. The line is shown and reaches the model with the next prompt; it never starts a turn.
 *
 * Each change belongs to the todos in progress when it was made, else the session (support/close-guard-rules.ts); a deleted or
 * cleared todo's changes fall back to the session. A todo with a ledger `check` is judged by it alone: its commands, else its verdicts,
 * and a runner's check asks no run. Another todo is judged by its own anchor, else the session's: the last labelled check line in the
 * brief or the agent's text, or, without ledger snapshots, a todo call's anchor. Changes outside a todo are judged only
 * once the loop started: an anchorloop SKILL.md was read, an anchor was stated, or a todo held one. Each command needs its latest run
 * or evidence row after the scope's last change, passing; no row a child reported covers a parent's change. A notice holds its scope
 * quiet until a change after a later pass, or a change to that todo's entry; a completed todo is named once at closing; a waiting
 * todo is not named. Only an unbound todo is asked to record its passing runs as evidence. All is read from the session branch, except
 * a branch-bound todo with a check: the ledger's `todo:phase` answer judges it (support/ledger-phase.ts), else the branch as above.
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { anchorLine, bound, callAnchor, changeScopes, childOwned, commandsOf, evidenceRows, isProse, isReport, judge, type LedgerTask, loopSkill, notice, repoRoot, type Run, squeeze, todoAnchor,
	toolPath, trim, type Verdict, waits } from "./support/close-guard-rules.ts";
import { applyPhase, askPhase, judgedByLedger } from "./support/ledger-phase.ts";

export const NOTICE_TYPE = "anchorloop-close-guard";

type Part = { type?: string; text?: string; id?: string; name?: string; arguments?: Record<string, unknown> };
type Message = { role?: string; content?: unknown; toolCallId?: string; isError?: boolean; structuredContent?: { exit_code?: unknown } };
type Outcome = { monitorId?: unknown; exitCode?: unknown };
type Entry = { type?: string; id?: string; customType?: string; details?: { change?: unknown; scopes?: unknown; evidenceKey?: string; monitorOutcome?: Outcome; notifications?: { monitorOutcome?: Outcome }[] }; data?: { v?: number; tasks?: LedgerTask[] }; message?: Message };

const partsOf = (message: Message): Part[] => (Array.isArray(message.content) ? (message.content as Part[]) : []);
const textOf = (message: Message) => typeof message.content === "string" ? message.content : partsOf(message).map(p => p.type === "text" ? p.text ?? "" : "").join("\n");

/** One change of this session: `named` once a notice covered it, and born named while a notice covers its scope's current stretch. */
type Change = { seq: number; id: string; code: boolean; named: boolean };
/** A scope's changes, and whether a notice covers its current stretch (until a passing run, or its todo's entry changes). */
type Scope = { task?: number; changes: Change[]; covered: boolean };

/** Reads the branch in order and judges each scope that holds a change of this session. */
export function read(branch: readonly Entry[], cwd = process.cwd(), root = repoRoot(cwd)): Verdict[] {
	const snapshot = (e: Entry) => e.type === "custom" && e.customType === "todo/v1" && e.data?.v === 1 && Array.isArray(e.data.tasks);
	const ledger = branch.some(snapshot), bins = toolPath(root), anchors = new Map<string, ReturnType<typeof todoAnchor>>();
	const ownOf = (t: LedgerTask) => { const k = JSON.stringify([t.anchor, t.metadata?.anchor, t.metadata?.sb?.spec?.check?.run, t.check]); if (!anchors.has(k)) anchors.set(k, todoAnchor(t, bins)); return anchors.get(k); };
	const calls = new Map<string, Part>(), monitors = new Map<string, string>();
	const runs: Run[] = [], rows: Run[] = [], scopes = new Map<string, Scope>(), reminded = new Set<string>();
	let tasks: LedgerTask[] = [], anchor: string[] | undefined, briefed = false, lastClose = -1, started = false;
	const taskOf = (s: Scope) => s.task === undefined ? undefined : tasks.find(t => t?.id === s.task);
	const cover = (s: Scope, covered: boolean) => { for (const c of s.changes) c.named = covered; s.covered = covered; };
	/** A deleted or cleared todo is no longer named; its changes, each with its own named state, become the session's. */
	const fold = (key: string) => {
		const s = scopes.get(key)!, session = scopes.get("session") ?? { changes: [], covered: false };
		scopes.delete(key);
		session.changes = [...session.changes, ...s.changes].sort((a, b) => a.seq - b.seq);
		scopes.set("session", session);
	};
	/** Rows a scope counts: a todo those recorded on it, the session every row; none a child reported, or recorded on a child's todo. */
	const counts = (s: Scope, r: Run) => !r.child && (s.task !== undefined ? r.task === s.task : !tasks.some(t => t?.id === r.task && childOwned(t)));
	/** A passing run or row of a scope's check ends the stretch its notice covered; without the ledger, as in 3.6.0, one notice holds. */
	const passed = (run: Run, row: boolean) => {
		if (ledger && run.ok) for (const s of scopes.values()) {
			const task = taskOf(s), own = task && ownOf(task);
			if (row ? counts(s, run) : own?.prose ? run.command.includes(own.text) : (own ? own.commands : anchor ?? []).some(c => run.command.includes(c))) s.covered = false;
		}
	};
	branch.forEach((entry, seq) => {
		const d = entry.details;
		if (entry.customType === NOTICE_TYPE && d?.evidenceKey) reminded.add(d.evidenceKey);
		if (entry.type === "custom_message" && entry.customType === NOTICE_TYPE && typeof d?.change === "string") {
			// A notice from before scopes covered every scope it saw.
			for (const [key, s] of scopes) if (!Array.isArray(d.scopes) || d.scopes.includes(key)) cover(s, true);
		}
		if (entry.type === "custom_message" && entry.customType === "pi-loop-monitor") for (const out of [d?.monitorOutcome, ...(d?.notifications ?? []).map(n => n?.monitorOutcome)]) {
			const command = monitors.get(String(out?.monitorId));
			if (command && typeof out?.exitCode === "number") { runs.push({ seq, command, ok: out.exitCode === 0 }); passed(runs.at(-1)!, false); }
		}
		if (snapshot(entry)) {
			const before = new Map(tasks.map(t => [t?.id, t]));
			tasks = entry.data!.tasks!;
			started ||= tasks.some(t => t && ownOf(t));
			for (const t of tasks) {
				const p = before.get(t?.id), s = scopes.get(`#${t?.id}`);
				if (t?.status === "completed" && p && p.status !== "completed") lastClose = seq;
				if (!t || !s || JSON.stringify(p) === JSON.stringify(t)) continue; // only todos holding a change are followed
				if (p?.uid !== t.uid) fold(`#${t.id}`); // an id reused after a clear is another todo
				// A change to the todo's entry, its closing included, names its changes again; a prose anchor, verdicts, or a closed todo keep quiet.
				else if (t.status !== "deleted" && !(t.status === "completed" && p?.status === "completed") && !ownOf(t)?.prose && ownOf(t)?.verdicts === undefined) cover(s, false);
			}
			for (const [key, s] of scopes) if (s.task !== undefined && !tasks.some(t => t?.id === s.task && t.status !== "deleted")) fold(key);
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
			if (part.name === "read" && ok && loopSkill(path)) started = true;
			else if ((part.name === "write" || part.name === "edit") && ok && !isReport(path, cwd, root)) {
				for (const task of changeScopes(tasks)) {
					const key = task === undefined ? "session" : `#${task}`;
					const s = scopes.get(key) ?? { task, changes: [], covered: false };
					s.changes.push({ seq, id: entry.id ?? `#${seq}`, code: !isProse(path), named: s.covered });
					scopes.set(key, s);
				}
			} else if (part.name === "bash" && typeof args?.command === "string") {
				runs.push({ seq, command: squeeze(args.command), ok });
				passed(runs.at(-1)!, false);
			} else if (part.name === "MonitorCreate" && typeof args?.command === "string" && ok) {
				const id = /Monitor #(\w+) started/.exec(textOf(message))?.[1];
				if (id) monitors.set(id, squeeze(args.command));
			} else if (part.name === "todo" && ok && args) for (const row of evidenceRows(args, seq)) rows.push(row), passed(row, true);
		}
	});
	const doing = tasks.filter(t => t?.status === "in_progress");
	// Without the loop started, the session's changes owe no anchor; a todo's are judged as before.
	if (!started && anchor === undefined) scopes.delete("session");
	return [...scopes].map(([key, s]) => {
		const task = taskOf(s);
		const last = s.changes.findLast(c => c.code) ?? s.changes.at(-1)!;
		const own = task && ownOf(task), prose = !!own?.prose, verdicts = own?.verdicts, commands = own ? own.commands : anchor;
		const mine = rows.filter(r => counts(s, r));
		const { missing, runIds } = judge(commands ?? [], runs, mine, last.seq);
		const evidence = mine.at(-1), evidenced = !!evidence && evidence.seq > last.seq && evidence.ok;
		const ran = prose && runs.filter(r => r.command.includes(own.text)).at(-1); // a passing run holding the whole prose anchor meets it
		const red = verdicts !== undefined ? verdicts > 0 : prose || commands === undefined ? !evidenced && !(ran && ran.ok && ran.seq > last.seq) : missing.length > 0;
		// Due while it holds a change no notice covered, unless its work waits; the session's waits when every todo in progress does.
		const quiet = s.changes.every(c => c.named) || (task ? waits(task) : lastClose < last.seq && doing.length > 0 && doing.every(waits));
		const handoffKey = JSON.stringify([task?.id, last.id, runIds]);
		// A bound todo's runs are the ledger's own witnesses, so only an unbound one is asked to record them.
		const handoff = own?.ledger && task && !bound(task) && !prose && commands?.length && !red && runIds.length === commands.length
			&& Math.min(...runIds) > (mine.at(-1)?.seq ?? -1) && !reminded.has(handoffKey) ? handoffKey : undefined;
		return { key, task: task?.id, uid: task?.uid, bound: !!task && judgedByLedger(task), change: last.id, seq: last.seq, anchor: commands, prose, verdicts, missing, red, quiet, handoff };
	});
}

export default function closeGuard(pi: ExtensionAPI) {
	pi.on("agent_before_settle", (event, ctx) => {
		const verdicts = read(ctx.sessionManager.getBranch() as Entry[], ctx.cwd);
		const asked = verdicts.filter(v => v.bound && !v.quiet); // the ledger judges a bound check (async); unanswered, the branch's reading stands
		const settle = (judged: Verdict[]) => {
			const ledger = pi.getAllTools().some(t => t.name === "todo" && t.parameters.properties?.evidence);
			const handoff = ledger ? judged.filter(v => v.handoff).sort((a, b) => b.seq - a.seq)[0] : undefined;
			const due = notice(judged); // a handoff line names the scopes still due after `Also:`
			const line = handoff ? trim(`anchorloop: use todo update on #${handoff.task} to append each unrecorded passing run to evidence: {command, result:"pass"} and include sha when known.${due ? ` Also: ${due.names}.` : ""}`) : due?.line;
			if (!line) return undefined;
			const named = due ? { change: due.change, scopes: due.scopes } : {};
			const entry = { type: "custom_message" as const, customType: NOTICE_TYPE, content: line, display: true, details: handoff ? { evidenceKey: handoff.handoff, ...named } : named };
			return { entries: [...event.entries, entry] };
		};
		return asked.length ? askPhase(pi.events, ctx.sessionManager.getSessionId(), asked.map(v => v.uid!))
			.then(reports => settle(reports ? verdicts.map(v => asked.includes(v) ? applyPhase(v, reports[v.uid!]) : v) : verdicts)) : settle(verdicts);
	});
}
