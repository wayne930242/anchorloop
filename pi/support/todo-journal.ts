/** Replay one getBranch() in entry order. Legacy snapshots keep the guard's original acceptance rule. */
import type { Entry } from "./branch-entries.ts";
import type { LedgerTask } from "./close-guard-rules.ts";

export const checkpoint = (e: Entry) => e.type === "custom" && e.customType === "todo/v1" && e.data?.v === 1 && Array.isArray(e.data.tasks);

const object = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const string = (x: unknown): x is string => typeof x === "string";
const text = (x: unknown): x is string => string(x) && x.length > 0;
const positive = (x: unknown) => typeof x === "number" && Number.isInteger(x) && x > 0;
const move = (x: unknown) => string(x) && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(x);
const optional = (x: unknown, valid: (x: unknown) => boolean) => x === undefined || valid(x);
const list = (valid: (x: unknown) => boolean) => (x: unknown) => Array.isArray(x) && x.every(valid);
const outcome = (x: unknown) => x === "pass" || x === "fail";
const verdict = (x: unknown) => object(x) && string(x.kind) && ["review", "visual", "acceptance", "other"].includes(x.kind) && text(x.text);

// Mirror the published todo/v1 fields. Unknown optional fields survive replay.
function check(c: unknown): boolean {
	return object(c) && optional(c.setup, list(text)) && optional(c.commands, list(text)) && optional(c.verdicts, list(verdict))
		&& optional(c.new, list(n => typeof n === "number" && Number.isInteger(n) && n >= 0))
		&& optional(c.reanchor, r => object(r) && list(string)(r.from) && string(r.at) && text(r.why))
		&& optional(c.runner, r => string(r) && /^[a-z][a-z0-9-]*$/.test(r))
		&& optional(c.result, r => string(r) && /^metadata(\.[A-Za-z_][A-Za-z0-9_-]*)+$/.test(r))
		&& optional(c.recorded, list(r => object(r) && verdict(r) && text(r.who) && outcome(r.result) && string(r.at)
			&& optional(r.head, h => string(h) && /^[0-9a-f]{7,64}$/.test(h))));
}

const event = (...keys: string[]) => (x: unknown) => object(x) && keys.every(k => text(x[k])) && string(x.at);
const live = (s: unknown) => s === "pending" || s === "in_progress" || s === "completed";
function task(t: unknown): t is LedgerTask {
	return object(t) && positive(t.id) && string(t.subject) && (live(t.status) || t.status === "deleted")
		&& optional(t.uid, u => string(u) && /^t_[a-z2-7]{10}$/.test(u))
		&& optional(t.origin, o => object(o) && text(o.session) && optional(o.id, positive))
		&& optional(t.moved, m => t.status === "deleted" && object(m) && move(m.moveId) && text(m.from) && text(m.to) && live(m.status)
			&& string(m.at) && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(m.at))
		&& optional(t.description, string) && optional(t.activeForm, string) && optional(t.owner, string)
		&& optional(t.blockedBy, list(positive)) && optional(t.metadata, object) && optional(t.anchor, text) && optional(t.check, check)
		&& optional(t.points, p => typeof p === "number" && p >= 0 && p <= 10)
		&& optional(t.graph, g => g === "single-loop" || g === "fan-out/fan-in" || g === "orchestrator-worker")
		&& optional(t.handedOver, event("to", "receipt", "line")) && optional(t.returned, list(event("link", "reason")))
		&& optional(t.settled, list(event("link", "line"))) && optional(t.source, text)
		&& optional(t.evidence, list(e => object(e) && text(e.command) && outcome(e.result) && string(e.at) && optional(e.sha, string)
			&& optional(e.ref, r => string(r) && [...r].length <= 64 && /^\S*$/.test(r))));
}

function fields(d: Record<string, unknown>): d is Record<string, unknown> & { nextId: number } {
	return d.v === 1 && positive(d.nextId) && optional(d.sessionId, text)
		&& optional(d.parent, p => object(p) && text(p.session) && text(p.item))
		&& optional(d.receivedMoves, a => Array.isArray(a) && a.every(move) && new Set(a).size === a.length);
}

/** Keep the previous valid entry until the entire replacement succeeds. Only tasks feed the guard. */
export function journal() {
	let base: string | undefined, depth = 0;
	let tasks: LedgerTask[] = [];
	let full: Entry["data"];
	return (entry: Entry): LedgerTask[] | undefined => {
		if (checkpoint(entry)) {
			full = entry.data;
			base = entry.id;
			depth = 0;
			tasks = full!.tasks!;
			return tasks;
		}
		const d: unknown = entry.data;
		if (entry.type !== "custom" || entry.customType !== "todo/delta-v1" || !text(entry.id) || !text(base) || entry.id === base || depth >= 31
			|| !object(d) || d.base !== base || !fields(d) || !text(d.sessionId) || !Array.isArray(d.changes) || !d.changes.every(task)) return;
		if (full && (!fields(full) || !tasks.every(task))) return;
		const next = new Map(tasks.map(t => [t.id, t]));
		if (next.size !== tasks.length || new Set(d.changes.map(t => t.id)).size !== d.changes.length) return;
		for (const t of d.changes) next.set(t.id, t);
		for (const id of next.keys()) if (id >= d.nextId) return;
		full = undefined;
		base = entry.id;
		depth++;
		tasks = [...next.values()];
		return tasks;
	};
}
