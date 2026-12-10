/**
 * The close guard's question to pi-todo-ledger (CONTRACT.md, Event `todo:phase`): whether each branch-bound todo with a check would
 * complete now, and what its check still lacks. The ledger answers from its completion gate, on the runs it witnessed, those of
 * children launched on the todo included, so the guard never re-derives a bound check. No answer within `ms`, a rejection, or a todo
 * the answer leaves out keeps the guard's own reading of that todo.
 */
import { bound, type LedgerTask, type Lacks, type Verdict } from "./close-guard-rules.ts";

/** One todo in the ledger's reply. */
export interface PhaseReport {
	phase?: string; bound?: boolean; head?: string; completable: boolean;
	missing?: { commands?: string[]; red?: string[]; verdicts?: { index: number; kind: string; text: string }[]; runner?: string };
	reason?: string;
}
type Bus = { emit(channel: string, data: unknown): void };

/** A branch-bound todo with a check and a uid: the ledger witnesses its runs, so its answer judges the todo. */
export const judgedByLedger = (t: LedgerTask) => bound(t) && !!t.check && typeof t.check === "object" && typeof t.uid === "string";

/** The ledger's reports by uid, or `undefined` when no ledger answered in `ms` (none loaded, another version, a rejection). */
export async function askPhase(events: Bus, session: string, items: string[], ms = 6000): Promise<Record<string, PhaseReport> | undefined> {
	const req: { v: 1; session: string; items: string[]; out?: Promise<{ items?: Record<string, PhaseReport> }> } = { v: 1, session, items, out: undefined };
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		events.emit("todo:phase", req);
		if (!req.out) return undefined;
		const late = new Promise<undefined>(done => { timer = setTimeout(done, ms, undefined); });
		const reply = await Promise.race([req.out, late]);
		return reply?.items && typeof reply.items === "object" ? reply.items : undefined;
	} catch {
		return undefined;
	} finally {
		clearTimeout(timer);
	}
}

/** The verdict as the ledger judges it: quiet when the todo would complete, else due with what its check lacks. */
export function applyPhase(v: Verdict, report: PhaseReport | undefined): Verdict {
	if (!report || typeof report.completable !== "boolean") return v;
	const m = report.missing ?? {};
	const lacks: Lacks = { commands: m.commands ?? [], red: m.red ?? [], verdicts: (m.verdicts ?? []).map(x => x.index), runner: m.runner, head: report.head, reason: report.reason };
	return { ...v, red: !report.completable, missing: lacks.commands, handoff: undefined, phase: lacks };
}
