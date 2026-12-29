// A differential property check of pi/close-guard.ts against the 3.6.0 guard (tests/fixtures/close-guard-3.6.0.ts).
// Seeded random sessions mix parent code edits inside and outside todos, todo start, pending, completion, deletion and clear,
// waits (`waitsOn`, `until`) set and cleared, child binding, unbinding and child evidence, the parent's own evidence rows (pass and
// fail), passing and failing runs, report writes, stated anchors, and command and prose todo anchors. A run settles after an event
// with probability 0.3 and always at the end, so one run can hold several events; each guard settles on its own copy of the branch,
// holding its own notices.
//
// Invariant: at every settle where 3.6.0 speaks, every code edit of the parent that its check has not met since, and whose scope does
// not wait, is listed by the new guard's line at that settle, or was already named: by a new notice listing its scope after it was
// made, or by one before it with nothing between that ends the stretch (a passing run of the scope's check, or a passing evidence
// row the scope counts). Its check is the todo's own anchor, else the session's stated anchor: a command is met when its latest run
// or counted row came after the edit and passed; a prose anchor, or none, when the latest row the scope counts did.
// Accepted divergence from 3.6.0: a change made later in a stretch a notice already covers is named by that notice, so a change to
// another todo does not bring the line back (3.6.0 repeats it on any todo list change), as without the ledger 3.6.0 itself gives one
// line per session. Sessions with no todo and no report write give 3.6.0's lines exactly. Every session starts the loop by reading an
// anchorloop SKILL.md first: before that, the new guard judges no change outside a todo, which 3.6.0 always did.
//
// Every incremental settle must also match a fresh replay of that exact branch, including its notices.
// Usage: node tests/close_guard_property.mjs <new guard> <3.6.0 guard> <cwd> <sequences> <first seed>; prints a JSON summary.
const [newPath, oldPath, cwd, count, first] = process.argv.slice(2);
const load = async (path) => {
	const handlers = {};
	(await import(path)).default({ on: (event, fn) => (handlers[event] = fn), getAllTools: () => [{ name: "todo", parameters: { properties: { evidence: {} } } }] });
	return (branch) => handlers.agent_before_settle({ entries: [] }, { cwd, sessionManager: { getBranch: () => branch } })?.entries.at(-1);
};
const [guardNew, guardOld, guardFull] = [await load(newPath), await load(oldPath), await load(newPath)];

function rng(seed) {
	let a = seed >>> 0;
	return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const CHECKS = ["make check", "npm test"], PROSE = "Design page is open for the boss";
const LEDGER_KINDS = ["edit", "edit", "edit", "edit", "report", "run", "run", "anchor", "create", "create", "status", "status", "delete", "clear",
	"bind", "unbind", "childrow", "row", "row", "wait", "unwait"];

/** One seeded session: events, each a list of branch entries with the ledger snapshots its todo calls would write, and where runs settle. */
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
	const events = [{ entries: call("read", { path: "skills/anchorloop/SKILL.md" }), settle: false }];
	for (let i = 0; i < length; i++) {
		const kind = pick(standalone ? ["edit", "edit", "run", "run", "anchor"] : LEDGER_KINDS), t = pick(tasks.filter(x => x.status !== "deleted"));
		let entries;
		if (kind === "edit") entries = call("edit", { path: `src/f${i}.py` });
		else if (kind === "report") entries = call("write", { path: "scratch/report.md" });
		else if (kind === "run") entries = call("bash", { command: pick(CHECKS) }, rand() < 0.6);
		else if (kind === "anchor") entries = [said(`Anchor: \`${pick(CHECKS)}\``)];
		else if (kind === "create") {
			const anchor = pick([...CHECKS, PROSE, undefined]);
			tasks.push({ id: nextId++, uid: `u${++uid}`, subject: `t${i}`, status: pick(["pending", "in_progress"]), ...(anchor ? { anchor } : {}) });
			entries = todo({ action: "create", subject: `t${i}`, ...(anchor ? { anchor } : {}) });
		} else if (kind === "clear") { tasks = []; entries = todo({ action: "clear" }); }
		else if (!t) continue;
		else if (kind === "status") { t.status = pick(["in_progress", "pending", "completed"]); entries = todo({ action: "update", id: t.id, status: t.status }); }
		else if (kind === "delete") { t.status = "deleted"; entries = todo({ action: "delete", id: t.id }); }
		else if (kind === "bind") { t.owner = "w1"; t.metadata = { ...t.metadata, herdr: { name: "w1", runs: [{ name: "w1", id: "r1" }] } }; entries = [snap()]; }
		else if (kind === "unbind") { t.owner = "main"; entries = todo({ action: "update", id: t.id, owner: "main" }); }
		else if (kind === "wait") { t.metadata = { ...t.metadata, ...(rand() < 0.5 ? { waitsOn: "CI" } : { until: "2099-12-01T09:00:00Z" }) }; entries = todo({ action: "update", id: t.id, metadata: t.metadata }); }
		else if (kind === "unwait") { const { waitsOn, until, ...rest } = t.metadata ?? {}; t.metadata = rest; entries = todo({ action: "update", id: t.id, metadata: rest }); }
		else if (kind === "childrow") entries = todo({ action: "update", id: t.id, evidence: [{ command: pick(CHECKS), result: "pass", ref: "child:w1" }] });
		else entries = todo({ action: "update", id: t.id, evidence: [{ command: pick([...CHECKS, "ls"]), result: rand() < 0.6 ? "pass" : "fail" }] });
		events.push({ entries, settle: rand() < 0.3 });
	}
	if (events.length) events.at(-1).settle = true;
	return { standalone, events, reports: events.some(e => e.entries.some(x => x.message?.content?.[0]?.name === "write")) };
}

const child = (t) => !!t?.metadata?.herdr?.name && t.owner === t.metadata.herdr.name;
const ahead = (s) => typeof s === "string" && Date.parse(s) > Date.now();
const waits = (t) => (t.status === "pending" || t.status === "in_progress") && (!!t.metadata?.waitsOn || ahead(t.metadata?.until));

/** Replays one session through both guards and returns the invariant's failures. */
function check(seed, stats) {
	const { standalone, events, reports } = session(seed);
	const branchNew = [], branchOld = [], edits = [], runs = [], rows = [], named = [], failures = [], calls = new Map();
	let tasks = [], stated, ledger = false, time = 0, lastClose = -1;
	const present = (e) => tasks.some(t => `#${t.id}` === e.key0 && t.uid === e.uid && t.status !== "deleted");
	for (const event of events) {
		for (const entry of event.entries) {
			time++;
			branchNew.push(entry), branchOld.push(entry);
			const m = entry.message;
			if (entry.customType === "todo/v1") {
				const before = new Map(tasks.map(t => [t.id, t]));
				tasks = entry.data.tasks, ledger = true;
				if (tasks.some(t => t.status === "completed" && before.has(t.id) && before.get(t.id).status !== "completed")) lastClose = time;
				for (const e of edits) if (e.folded === undefined && e.key0 !== "session" && !present(e)) e.folded = time;
			} else if (m?.role === "assistant" && m.content[0].type === "text") stated = /`([^`]+)`/.exec(m.content[0].text)?.[1];
			else if (m?.role === "assistant") calls.set(m.content[0].id, m.content[0]);
			else if (m?.role === "toolResult") {
				const part = calls.get(m.toolCallId);
				if (part.name === "bash") runs.push({ time, command: part.arguments.command, ok: !m.isError, stated });
				if (part.name === "todo") for (const r of part.arguments.evidence ?? [])
					rows.push({ time, task: part.arguments.id, command: r.command, ok: r.result === "pass", child: !!r.ref, onChild: child(tasks.find(t => t.id === part.arguments.id)) });
				if (part.name === "edit") {
					const doing = tasks.filter(t => t.status === "in_progress" && !child(t)), anchored = doing.filter(t => t.anchor);
					for (const t of doing.length ? (anchored.length ? anchored : doing) : [undefined])
						edits.push({ time, key0: t ? `#${t.id}` : "session", uid: t?.uid, id: t?.id, anchor: t?.anchor });
				}
			}
		}
		if (!event.settle) continue;
		const [lineNew, lineOld] = [guardNew(branchNew), guardOld(branchOld)];
		// Give the full reader a fresh leaf object each time, so the next branch cannot extend its cursor.
		const full = guardFull([...branchNew.slice(0, -1), { ...branchNew.at(-1) }]);
		if (JSON.stringify(lineNew) !== JSON.stringify(full)) failures.push({ seed, time, incremental: lineNew, full });
		time++;
		if (lineNew) branchNew.push(lineNew), stats.newLines++, named.push({ time, scopes: lineNew.details?.scopes ?? [] });
		if (lineOld) branchOld.push(lineOld), stats.oldLines++;
		stats.settles++;
		if (standalone && !reports && lineNew?.content !== lineOld?.content) failures.push({ seed, time, standalone: true, old: lineOld?.content ?? null, new: lineNew?.content ?? null });
		if (!lineOld) continue;
		const doing = tasks.filter(t => t.status === "in_progress");
		const sessionLast = Math.max(-1, ...edits.filter(e => e.key0 === "session" || e.folded !== undefined).map(e => e.time));
		for (const e of edits) {
			const folded = e.folded !== undefined, keyAt = (at) => folded && e.folded <= at ? "session" : e.key0;
			const task = folded || e.key0 === "session" ? undefined : tasks.find(t => t.id === e.id);
			if (task ? waits(task) : lastClose < sessionLast && doing.length > 0 && doing.every(waits)) continue; // its work waits
			const counted = rows.filter(r => !r.child && (task ? r.task === task.id : !child(tasks.find(t => t.id === r.task))));
			const own = task?.anchor, command = own ? (own === PROSE ? undefined : own) : stated;
			const latest = command ? [...runs.filter(r => r.command === command), ...counted.filter(r => r.command.includes(command))].sort((a, b) => a.time - b.time).at(-1) : counted.at(-1);
			if (latest && latest.time > e.time && latest.ok) continue; // its check is met since
			// What ends the stretch of e's scope as e was made: a passing run of its check then, or a passing row it counted.
			const ends = (r) => r.ok && ("onChild" in r ? !r.child && (e.key0 === "session" ? !r.onChild : r.task === e.id)
				: e.anchor === PROSE ? false : r.command === (e.key0 === "session" ? r.stated : e.anchor ?? r.stated));
			const covered = named.some(n => n.scopes.includes(keyAt(n.time)) && (n.time > e.time
				|| (n.time < e.time && n.scopes.includes(e.key0) && (!ledger || ![...runs, ...rows].some(r => r.time > n.time && r.time < e.time && ends(r))))));
			if (!covered) failures.push({ seed, time, edit: e.time, scope: keyAt(time), old: lineOld.content, new: lineNew?.content ?? null });
		}
	}
	return failures;
}

const stats = { sequences: 0, settles: 0, oldLines: 0, newLines: 0 }, failures = [];
const started = Date.now();
for (let seed = Number(first); seed < Number(first) + Number(count); seed++) stats.sequences++, failures.push(...check(seed, stats));
console.log(JSON.stringify({ ...stats, ms: Date.now() - started, failures: failures.length, examples: failures.slice(0, 5) }));
