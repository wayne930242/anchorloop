import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import register from "../pi/close-guard.ts";

function guard(cwd = process.cwd()) {
	let settle;
	register({ on: (name, fn) => { if (name === "agent_before_settle") settle = fn; }, getAllTools: () => [] });
	return (branch, session = "one") => settle({ entries: [] }, {
		cwd, sessionManager: { getBranch: () => [...branch], getSessionId: () => session },
	})?.entries[0]?.content;
}

const call = (name, id, args) => ({ type: "message", id, message: { role: "assistant", content: [{ type: "toolCall", id, name, arguments: args }] } });
const result = id => ({ type: "message", id: `r-${id}`, message: { role: "toolResult", toolCallId: id } });
const write = () => [call("edit", "w", { path: "app.ts" }), result("w")];
const anchor = { type: "message", id: "a", message: { role: "user", content: "Anchor: `make test`" } };
const snapshot = tasks => ({ type: "custom", id: "s", customType: "todo/v1", data: { v: 1, nextId: 2, tasks } });

function counted(entry) {
	let reads = 0;
	return { entry: { ...entry, get message() { ++reads; return entry.message; } }, reads: () => reads };
}

test("a settle reads only appended messages, including a result whose call preceded the last settle", () => {
	const settle = guard(), first = counted(anchor), last = counted(result("w"));
	const branch = [first.entry, write()[0]];
	assert.equal(settle(branch), undefined);
	branch.push(last.entry);
	assert.match(settle(branch), /make test/);
	assert.match(settle(branch), /make test/);
	branch.push(call("bash", "b", { command: "make test" }), result("b"));
	assert.equal(settle(branch), undefined);
	assert.deepEqual([first.reads(), last.reads()], [1, 1]);
});

test("replay on a sibling leaf, a shorter branch, another session or a replaced history", () => {
	const settle = guard(), first = counted(anchor);
	const branch = [first.entry, ...write()];
	assert.match(settle(branch), /make test/);
	assert.match(settle(branch, "two"), /make test/);
	assert.equal(first.reads(), 2);
	const sibling = [first.entry, call("bash", "b", { command: "make test" }), result("b")];
	assert.equal(settle(sibling, "two"), undefined);
	assert.equal(settle([first.entry], "two"), undefined);
	assert.equal(first.reads(), 4);
	assert.match(settle(branch, "two"), /make test/);
	assert.equal(first.reads(), 4, "the rewound branch is now the prefix");
	assert.equal(settle([{ type: "compaction", id: "c" }, ...write()], "two"), undefined);
});

test("a late anchor still sees earlier edits, and the first checkpoint changes how earlier todo calls count", () => {
	const settle = guard(), branch = write();
	assert.equal(settle(branch), undefined);
	branch.push(call("todo", "t", { anchor: "make legacy" }));
	assert.match(settle(branch), /make legacy/);
	branch.push(snapshot([]));
	assert.equal(settle(branch), undefined);
	branch.push(anchor);
	assert.match(settle(branch), /make test/);
});

test("a newly installed executable changes the reading of a legacy prose anchor", t => {
	const root = mkdtempSync(join(tmpdir(), "anchor-bin-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	const settle = guard(root), branch = [snapshot([{ id: 1, subject: "fix", status: "in_progress", anchor: "LocalCheck run" }]), ...write()];
	assert.match(settle(branch), /names no command/);
	const bin = join(root, ".venv", "bin");
	mkdirSync(bin, { recursive: true });
	writeFileSync(join(bin, "LocalCheck"), "#!/bin/sh\n", { mode: 0o755 });
	assert.match(settle(branch), /`LocalCheck run`/);
});

test("replay carries delta bases and notices, but rechecks a wait even without new entries", (t) => {
	t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-01-01T00:00:00Z") });
	const task = { id: 1, subject: "fix", status: "in_progress", check: { commands: ["make test"] } };
	const settle = guard(), branch = [snapshot([task]), ...write()];
	assert.match(settle(branch), /under #1/);
	const wait = { ...task, metadata: { until: "2026-01-01T00:00:01Z" } };
	branch.push({ type: "custom", id: "d", customType: "todo/delta-v1", data: { v: 1, base: "s", sessionId: "one", nextId: 2, changes: [wait] } });
	assert.equal(settle(branch), undefined);
	t.mock.timers.tick(1000);
	assert.match(settle(branch), /under #1/);
	branch.push({ type: "custom_message", id: "n", customType: "anchorloop-close-guard", details: { change: "r-w", scopes: ["#1"] } });
	assert.equal(settle(branch), undefined);
});
