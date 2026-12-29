/** A settle can extend the last replay only along the same immutable session branch. */
import { homedir } from "node:os";
import type { Entry } from "./branch-entries.ts";
import { type LedgerTask, repoRoot, todoAnchor, toolPath, type Verdict } from "./close-guard-rules.ts";
import { checkpoint } from "./todo-journal.ts";

/** Legacy prose depends on whether a local executable exists, even when the branch itself hasn't changed. */
export function anchorCache(root: string) {
	const home = homedir(), bins = toolPath(root), anchors = new Map<string, ReturnType<typeof todoAnchor>>();
	const legacy = new Map<LedgerTask, boolean>();
	const ownOf = (t: LedgerTask) => {
		const key = JSON.stringify([t.anchor, t.metadata?.anchor, t.metadata?.sb?.spec?.check?.run, t.check]);
		if (!anchors.has(key)) {
			const value = todoAnchor(t, bins);
			anchors.set(key, value);
			if (value && !t.check && !value.text.includes("`")) legacy.set(t, value.prose);
		}
		return anchors.get(key);
	};
	const reusable = () => {
		if (home !== homedir() || bins !== toolPath(root)) return false;
		for (const [task, prose] of legacy) if (todoAnchor(task, bins)?.prose !== prose) return false;
		return true;
	};
	return { ownOf, reusable };
}

interface Replay {
	visit(entry: Entry, seq: number): void;
	verdicts(): Verdict[];
	reusable(): boolean;
}
interface Cursor {
	session?: string;
	cwd: string;
	root: string;
	length: number;
	last: Entry;
	ledger: boolean;
	state: Replay;
}

export function branchReader(start: (cwd: string, root: string, ledger: boolean) => Replay) {
	let cursor: Cursor | undefined;
	return (branch: readonly Entry[], cwd: string, session?: string, root = repoRoot(cwd)) => {
		let previous = cursor;
		cursor = undefined; // a failed replay must never leave a partially advanced cursor
		// SessionManager returns a new array of the same entry objects. A reloaded journal may reuse ids.
		if (previous && (previous.session !== session || previous.cwd !== cwd || previous.root !== root ||
			branch[previous.length - 1] !== previous.last || !previous.state.reusable())) previous = undefined;
		// The first ledger checkpoint changes the interpretation of every earlier todo call and passing run.
		const ledger = previous?.ledger || (previous ? branch.slice(previous.length) : branch).some(checkpoint);
		if (previous && previous.ledger !== ledger) previous = undefined;
		const state = previous?.state ?? start(cwd, root, ledger);
		for (let i = previous?.length ?? 0; i < branch.length; i++) state.visit(branch[i], i);
		const result = state.verdicts(), last = branch.at(-1);
		if (last?.id) cursor = { session, cwd, root, length: branch.length, last, ledger, state };
		return result;
	};
}
