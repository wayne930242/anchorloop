/**
 * The close guard: when a run settles after a file change of this session with no passing run of its check since, it adds one line
 * to the session, shown and sent with the next prompt; it never starts a turn. docs/how-it-works.md, "The close guard", states the rules.
 *
 * Each change belongs to the todos in progress when it was made, else the session (support/close-guard-rules.ts). A todo is judged by
 * its ledger `check`, else its own anchor, else the session's: the last labelled check line of the brief or the agent's text. Each
 * command needs its latest run or evidence row after the scope's last change, passing. A notice holds its scope quiet until a change
 * after a later pass. All is read from the session branch, except a branch-bound todo with a check, which the ledger's `todo:phase`
 * answer judges (support/ledger-phase.ts).
 */
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { absolute, anchorLine, binding, bound, callAnchor, changeScopes, childOwned, closing, commandsOf, evidenceRows, handedOver, isProse, isReport, judge, type LedgerTask, loopSkill,
	NOTICE_TYPE, type Run, squeeze, type Verdict, waits } from "./support/close-guard-rules.ts";
import { type Entry, type Part, partsOf, textOf } from "./support/branch-entries.ts";
import { anchorCache, branchReader } from "./support/guard-replay.ts";
import { journal } from "./support/todo-journal.ts";
import { judgeBound } from "./support/ledger-phase.ts";

export { NOTICE_TYPE };

/** One change of this session: `named` once a notice covered it, and born named while a notice covers its scope's current stretch. */
type Change = { seq: number; id: string; code: boolean; named: boolean; path: string };
/** A scope's changes, whether a notice covers its current stretch (until a passing run, or its todo's entry changes), and whether a train holds its todo. */
type Scope = { task?: number; changes: Change[]; covered: boolean; handed?: boolean };

/** Accumulate branch facts; each settle judges them again against the current time and ledger. */
function start(cwd: string, root: string, ledger: boolean) {
	const replay = journal(), { ownOf, reusable } = anchorCache(root);
	const calls = new Map<string, Part>(), monitors = new Map<string, string>();
	const runs: Run[] = [], rows: Run[] = [], scopes = new Map<string, Scope>(), reminded = new Set<string>();
	let tasks: LedgerTask[] = [], anchor: string[] | undefined, briefed = false, lastClose = -1, started = false, importing = false;
	const taskOf = (s: Scope) => s.task === undefined ? undefined : tasks.find(t => t?.id === s.task);
	const cover = (s: Scope, covered: boolean) => { for (const c of s.changes) c.named = covered; s.covered = covered; };
	/** A deleted or cleared todo is no longer named; its changes, each with its own named state, become the session's, unless a train holds them. */
	const fold = (key: string) => {
		const s = scopes.get(key)!, session = scopes.get("session") ?? { changes: [], covered: false };
		scopes.delete(key);
		if (s.handed) return;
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
	const visit = (entry: Entry, seq: number) => {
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
		const snapshot = replay(entry);
		if (snapshot) {
			const before = new Map(tasks.map(t => [t?.id, t]));
			tasks = snapshot;
			started ||= tasks.some(t => t && ownOf(t));
			for (const t of tasks) {
				const p = before.get(t?.id), s = scopes.get(`#${t?.id}`), handed = handedOver(t, p, s?.handed ?? false, importing);
				if (t?.status === "completed" && p && p.status !== "completed" && !handed) lastClose = seq;
				if (!t || !s || JSON.stringify(p) === JSON.stringify(t)) continue; // only todos holding a change are followed
				if (p?.uid !== t.uid) fold(`#${t.id}`); // an id reused after a clear is another todo
				if (t.status !== "deleted") s.handed = handed;
				// A change to the todo's entry, its closing included, names its changes again; a prose anchor, verdicts, or a closed todo keep quiet.
				if (p?.uid === t.uid && t.status !== "deleted" && !(t.status === "completed" && p?.status === "completed") && !ownOf(t)?.prose && ownOf(t)?.verdicts === undefined) cover(s, false);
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
			importing = partsOf(message).some(p => p.type === "toolCall" && p.name === "todo" && p.arguments?.action === "import"); // until its result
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
			if (part.name === "todo" && args?.action === "import") importing = false;
			if (part.name === "read" && ok && loopSkill(path)) started = true;
			else if ((part.name === "write" || part.name === "edit") && ok && !isReport(path, cwd, root)) {
				for (const task of changeScopes(tasks)) {
					const key = task === undefined ? "session" : `#${task}`;
					const s = scopes.get(key) ?? { task, changes: [], covered: false };
					s.changes.push({ seq, id: entry.id ?? `#${seq}`, code: !isProse(path), named: s.covered, path: absolute(path, cwd) });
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
	};
	const verdict = ([key, s]: [string, Scope], doing: LedgerTask[]) => {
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
		return { key, task: task?.id, uid: task?.uid, bind: task && binding(task), paths: [...new Set(s.changes.map(c => c.path))], change: last.id, seq: last.seq, anchor: commands, prose,
			verdicts, missing, red, quiet, handoff };
	};
	const verdicts = () => {
		const doing = tasks.filter(t => t?.status === "in_progress");
		// Keep early edits: a later anchor can make the session's changes due.
		return [...scopes].filter(([key, s]) => !s.handed && (key !== "session" || started || anchor !== undefined)).map(pair => verdict(pair, doing));
	};
	return { visit, verdicts, reusable };
}

/** One independent, full replay. */
export function read(branch: readonly Entry[], cwd = process.cwd(), root?: string): Verdict[] {
	return branchReader(start)(branch, cwd, undefined, root);
}

export default function closeGuard(pi: ExtensionAPI) {
	const settle = branchReader(start);
	pi.on("agent_before_settle", (event, ctx) => {
		const close = (judged: Verdict[]) => {
			const entry = closing(judged, pi.getAllTools().some(t => t.name === "todo" && t.parameters.properties?.evidence));
			return entry ? { entries: [...event.entries, entry] } : undefined;
		};
		// A bound check is the ledger's to judge, so the settle waits on its answer, at most six seconds; otherwise it is synchronous.
		const session = ctx.sessionManager.getSessionId?.();
		const verdicts = settle(ctx.sessionManager.getBranch() as Entry[], ctx.cwd, session);
		const judged = judgeBound(verdicts, pi.events, () => session);
		return Array.isArray(judged) ? close(judged) : judged.then(close);
	});
}
