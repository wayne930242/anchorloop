// A differential property check of pi/close-guard.ts against the 3.6.0 guard (tests/fixtures/close-guard-3.6.0.ts).
// Seeded random sessions mix parent code edits inside and outside todos, todo start, pending, completion, deletion and clear,
// child binding, unbinding and child evidence, passing and failing runs, report writes and stated anchors. Both guards settle
// after every event, each on its own copy of the branch holding its own notices.
//
// Invariant: at every settle where 3.6.0 speaks, every code edit of the parent whose check has not passed since (the check of the
// todo it belongs to, else the session's stated anchor; a run passes when the latest run of that command came after the edit and
// passed) is listed by the new guard's line at that settle, or was already named: by a new notice listing its scope after it was
// made, or by one before it with no passing run of its check in between. Sessions with no todo and no report write give 3.6.0's
// lines exactly.
//
// Usage: node tests/close_guard_property.mjs <new guard> <3.6.0 guard> <cwd> <sequences> <first seed>; prints a JSON summary.
const [newPath, oldPath, cwd, count, first] = process.argv.slice(2);
const load = async (path) => {
	const handlers = {};
	(await import(path)).default({ on: (event, fn) => (handlers[event] = fn), getAllTools: () => [{ name: "todo", parameters: { properties: { evidence: {} } } }] });
	return (branch) => handlers.agent_before_settle({ entries: [] }, { cwd, sessionManager: { getBranch: () => branch } })?.entries.at(-1);
};
const [guardNew, guardOld] = [await load(newPath), await load(oldPath)];

function rng(seed) {
	let a = seed >>> 0;
	return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const CHECKS = ["make check", "npm test"];
const LEDGER_KINDS = ["edit", "edit", "edit", "report", "run", "run", "anchor", "create", "create", "status", "status", "delete", "clear", "bind", "unbind", "childrow"];

/** One seeded session: its events, each a list of branch entries, built with the ledger snapshots its todo calls would write. */
function session(seed) {
	const rand = rng(seed), pick = (xs) => xs[Math.floor(rand() * xs.length)];
	const standalone = rand() < 0.25, length = 8 + Math.floor(rand() * 24);
	let n = 0, tasks = [], nextId = 1, uid = 0;
	const id = () => `${seed}-${++n}`;
	const said = (text) => ({ type: "message", id: id(), message: { role: "assistant", content: [{ type: "text", text }] } });
	const call = (name, args, ok = true, between = []) => {
		const c = id();
		return [{ type: "message", id: id(), message: { role: "assistant", content: [{ type: "toolCall", id: c, name, arguments: args }] } }, ...between,
			{ type: "message", id: id(), message: { role: "toolResult", toolCallId: c, toolName: name, content: [{ type: "text", text: ok ? "ok" : "exit 1" }], isError: !ok } }];
	};
	const snap = () => ({ type: "custom", id: id(), customType: "todo/v1", data: { v: 1, tasks: structuredClone(tasks), nextId } });
	const todo = (args) => call("todo", args, true, [snap()]);
	const events = [];
	for (let i = 0; i < length; i++) {
		const kind = pick(standalone ? ["edit", "edit", "run", "run", "anchor"] : LEDGER_KINDS), t = pick(tasks.filter(x => x.status !== "deleted"));
		if (kind === "edit") events.push(call("edit", { path: `src/f${i}.py` }));
		else if (kind === "report") events.push(call("write", { path: "scratch/report.md" }));
		else if (kind === "run") events.push(call("bash", { command: pick(CHECKS) }, rand() < 0.6));
		else if (kind === "anchor") events.push([said(`Anchor: \`${pick(CHECKS)}\``)]);
		else if (kind === "create") {
			const anchor = pick([...CHECKS, undefined]);
			tasks.push({ id: nextId++, uid: `u${++uid}`, subject: `t${i}`, status: pick(["pending", "in_progress"]), ...(anchor ? { anchor } : {}) });
			events.push(todo({ action: "create", subject: `t${i}`, ...(anchor ? { anchor } : {}) }));
		} else if (kind === "clear") { tasks = []; events.push(todo({ action: "clear" })); }
		else if (!t) continue;
		else if (kind === "status") { t.status = pick(["in_progress", "pending", "completed"]); events.push(todo({ action: "update", id: t.id, status: t.status })); }
		else if (kind === "delete") { t.status = "deleted"; events.push(todo({ action: "delete", id: t.id })); }
		else if (kind === "bind") { t.owner = "w1"; t.metadata = { herdr: { name: "w1", runs: [{ name: "w1", id: "r1" }] } }; events.push([snap()]); }
		else if (kind === "unbind") { t.owner = "main"; events.push(todo({ action: "update", id: t.id, owner: "main" })); }
		else events.push(todo({ action: "update", id: t.id, evidence: [{ command: pick(CHECKS), result: "pass", ref: "child:w1" }] }));
	}
	return { standalone, events, reports: events.some(e => e.some(x => x.message?.content?.[0]?.name === "write")) };
}

/** Replays one session through both guards and returns the invariant's failures. */
function check(seed, stats) {
	const { standalone, events, reports } = session(seed);
	const branchNew = [], branchOld = [], edits = [], runs = [], named = [], failures = [], calls = new Map();
	let tasks = [], stated, ledger = false, time = 0;
	const child = (t) => !!t.metadata?.herdr?.name && t.owner === t.metadata.herdr.name;
	const present = (key, uid) => tasks.some(t => `#${t.id}` === key && t.uid === uid && t.status !== "deleted");
	const anchorOf = (e, at) => (e.key0 === "session" || (e.folded !== undefined && e.folded <= at) ? undefined : e.anchor) ?? stated;
	for (const event of events) {
		for (const entry of event) {
			time++;
			branchNew.push(entry), branchOld.push(entry);
			const m = entry.message;
			if (entry.customType === "todo/v1") {
				tasks = entry.data.tasks, ledger = true;
				for (const e of edits) if (e.folded === undefined && e.key0 !== "session" && !present(e.key0, e.uid)) e.folded = time;
			} else if (m?.role === "assistant" && m.content[0].type === "text") stated = /`([^`]+)`/.exec(m.content[0].text)?.[1];
			else if (m?.role === "assistant") calls.set(m.content[0].id, m.content[0]);
			else if (m?.role === "toolResult") {
				const part = calls.get(m.toolCallId);
				if (part.name === "bash") runs.push({ time, command: part.arguments.command, ok: !m.isError, stated });
				if (part.name === "edit") {
					const doing = tasks.filter(t => t.status === "in_progress" && !child(t)), anchored = doing.filter(t => t.anchor);
					for (const t of doing.length ? (anchored.length ? anchored : doing) : [undefined])
						edits.push({ time, key0: t ? `#${t.id}` : "session", uid: t?.uid, anchor: t?.anchor });
				}
			}
		}
		const [lineNew, lineOld] = [guardNew(branchNew), guardOld(branchOld)];
		time++;
		if (lineNew) branchNew.push(lineNew), stats.newLines++, named.push({ time, scopes: lineNew.details?.scopes ?? [] });
		if (lineOld) branchOld.push(lineOld), stats.oldLines++;
		stats.settles++;
		if (standalone && !reports && lineNew?.content !== lineOld?.content) failures.push({ seed, time, standalone: true, old: lineOld?.content ?? null, new: lineNew?.content ?? null });
		if (!lineOld) continue;
		for (const e of edits) {
			const keyAt = (at) => e.folded !== undefined && e.folded <= at ? "session" : e.key0;
			const command = anchorOf(e, time), latest = runs.findLast(r => r.command === command);
			if (command && latest && latest.time > e.time && latest.ok) continue; // its check passed since
			const own = (r) => r.ok && r.command === (e.key0 === "session" ? r.stated : e.anchor ?? r.stated);
			const covered = named.some(n => n.scopes.includes(keyAt(n.time)) && (n.time > e.time
				|| (n.time < e.time && n.scopes.includes(e.key0) && (!ledger || !runs.some(r => r.time > n.time && r.time < e.time && own(r))))));
			if (!covered) failures.push({ seed, time, edit: e.time, scope: keyAt(time), old: lineOld.content, new: lineNew?.content ?? null });
		}
	}
	return failures;
}

const stats = { sequences: 0, settles: 0, oldLines: 0, newLines: 0 }, failures = [];
const started = Date.now();
for (let seed = Number(first); seed < Number(first) + Number(count); seed++) stats.sequences++, failures.push(...check(seed, stats));
console.log(JSON.stringify({ ...stats, ms: Date.now() - started, failures: failures.length, examples: failures.slice(0, 5) }));
