"""Loads pi/close-guard.ts with a stub pi API and replays a session branch against its settle handler."""

import json
import os
import shutil
import tempfile
import subprocess
import time
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
EXTENSION = REPO / "pi" / "close-guard.ts"

# The commands the tests' todo anchors start with, as fake executables: a todo anchor is a command when its first word resolves on PATH.
FAKE_BIN = tempfile.mkdtemp(prefix="close-guard-bin-")
for name in ("make", "npm", "go", "pytest", "python3", "uv", "sh", "grep"):
    Path(FAKE_BIN, name).write_text("#!/bin/sh\n")
    Path(FAKE_BIN, name).chmod(0o755)

HARNESS = """
const [extensionUrl, branchJson, entriesJson] = process.argv.slice(1);
const handlers = {};
const tools = [];
// The ledger's `todo:phase` answer: null for no ledger, "reject", "hang", or the reply `{ items }`.
const phase = JSON.parse(process.argv[5] ?? "null"), asked = [];
const events = { emit: (channel, req) => { if (channel !== "todo:phase" || phase === null) return; asked.push({ ...req });
	req.out = phase === "reject" ? Promise.reject(new Error("down")) : phase === "hang" ? new Promise(() => {}) : Promise.resolve(phase); } };
const pi = { events, getAllTools: () => JSON.parse(process.argv[4]), on: (event, fn) => { (handlers[event] ??= []).push(fn); }, registerTool: (tool) => tools.push(tool.name) };
const { default: register } = await import(extensionUrl);
register(pi);
const branch = JSON.parse(branchJson);
const ctx = { cwd: process.cwd(), sessionManager: { getBranch: () => branch, getSessionId: () => "sess-1" } };
const event = { outcome: "completed", entries: JSON.parse(entriesJson), continue: false };
let result = null;
for (const fn of handlers.agent_before_settle ?? []) result = (await fn(event, ctx)) ?? result;
console.log(JSON.stringify({ result, tools, events: Object.keys(handlers), asked }));
"""


def say(text: str) -> dict:
    return {"type": "message", "id": f"a{abs(hash(text)) % 10**8}", "message": {"role": "assistant", "content": [{"type": "text", "text": text}]}}


def call(name: str, call_id: str, **arguments) -> dict:
    return {"type": "message", "id": f"c-{call_id}", "message": {"role": "assistant", "content": [{"type": "toolCall", "id": call_id, "name": name, "arguments": arguments}]}}


def result(name: str, call_id: str, is_error: bool = False, text: str = "ok") -> dict:
    return {"type": "message", "id": f"r-{call_id}", "message": {"role": "toolResult", "toolCallId": call_id, "toolName": name,
                                                              "content": [{"type": "text", "text": text}], "isError": is_error}}


def user(content) -> dict:
    return {"type": "message", "id": f"u{abs(hash(str(content))) % 10**8}", "message": {"role": "user", "content": content}}


def monitor(call_id: str, command: str, monitor_id: str) -> list[dict]:
    return [call("MonitorCreate", call_id, command=command), result("MonitorCreate", call_id, text=f"Monitor #{monitor_id} started: {command}")]


def outcome(monitor_id: str, exit_code: int) -> dict:
    return {"type": "custom_message", "id": f"o{monitor_id}-{exit_code}", "customType": "pi-loop-monitor", "content": "done",
            "details": {"monitorOutcome": {"monitorId": monitor_id, "status": "completed", "exitCode": exit_code}}}


def todos(*tasks: dict) -> dict:
    return {"type": "custom", "id": f"s{abs(hash(json.dumps(tasks))) % 10**8}", "customType": "todo/v1", "data": {"v": 1, "tasks": list(tasks), "nextId": 9}}


def delta(base: dict, entry_id: str, *changes: dict) -> dict:
    return {"type": "custom", "id": entry_id, "customType": "todo/delta-v1",
            "data": {"v": 1, "base": base["id"], "changes": list(changes), "sessionId": "sess-1", "nextId": 9}}


def edit(call_id: str, path: str = "src/app.py") -> list[dict]:
    return [call("edit", call_id, path=path), result("edit", call_id)]


def loop(path: str = "/opt/pi/node_modules/pi-anchorloop/skills/coding/SKILL.md") -> list[dict]:
    """Reading an anchorloop skill starts the loop, so the session's changes outside a todo owe an anchor."""
    return [call("read", "l0", path=path), result("read", "l0")]


def bash(call_id: str, command: str, ok: bool = True) -> list[dict]:
    return [call("bash", call_id, command=command), result("bash", call_id, is_error=not ok, text="" if ok else "Command exited with code 1")]


@unittest.skipUnless(shutil.which("node"), "node is required to load the pi extension")
class TestCloseGuard(unittest.TestCase):
    def settle(self, branch: list[dict], entries: list[dict] | None = None, ledger: bool = True, todo: bool = True, path: str = FAKE_BIN, phase=None, cwd=REPO) -> dict:
        """Runs the settle handler in this repository; `ledger` offers a todo tool with evidence, `todo` any todo tool at all, `phase` the ledger's answer."""
        tools = [{"name": "todo", "parameters": {"properties": {"evidence": {}} if ledger else {}}}] if todo else []
        proc = subprocess.run([shutil.which("node"), "--input-type=module", "-e", HARNESS, EXTENSION.as_uri(), json.dumps(branch), json.dumps(entries or []), json.dumps(tools),
                               json.dumps(phase)],
                              capture_output=True, text=True, cwd=cwd, env={**os.environ, "PATH": path})
        self.assertEqual(proc.returncode, 0, proc.stderr)
        return json.loads(proc.stdout.strip().splitlines()[-1])

    def notice(self, branch: list[dict]) -> str | None:
        return self.line(self.settle(branch)["result"])

    def line(self, out: dict | None) -> str | None:
        if not out:
            return None
        self.assertNotIn("continue", out, "the guard never forces a turn")
        added = out["entries"]
        self.assertEqual(len(added), 1)
        self.assertEqual(added[0]["type"], "custom_message")
        self.assertEqual(added[0]["customType"], "anchorloop-close-guard")
        text = added[0]["content"]
        self.assertNotIn("\n", text, "the notice is a single line")
        self.assertLessEqual(len(text), 200)
        return text

    def test_incremental_settles(self) -> None:
        proc = subprocess.run([shutil.which("node"), "--test", "tests/close-guard-incremental.mjs"],
                              cwd=REPO, capture_output=True, text=True, timeout=30)
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)

    def test_mixed_ledger_matches_full_snapshots_at_each_transition(self) -> None:
        first = {"id": 1, "subject": "first", "status": "in_progress", "anchor": "make check"}
        second = {**first, "id": 2, "anchor": "pytest -q"}
        waiting = {**first, "metadata": {"waitsOn": "CI"}}
        closed = {**second, "status": "completed"}
        start = todos()
        added = delta(start, "a", waiting, second)
        resumed = delta(added, "b", first)
        done = delta(resumed, "c", closed)
        mixed = [start, say("working"), added, *edit("e")]
        full = [start, say("working"), todos(waiting, second), *edit("e")]
        self.assertEqual(self.settle(mixed), self.settle(full))
        evidence = [call("todo", "t", action="update", id=2, evidence=[{"command": "pytest -q", "result": "pass"}]), result("todo", "t")]
        mixed.extend([*evidence, resumed, done])
        full.extend([*evidence, todos(first, second), todos(first, closed)])
        self.assertEqual(self.settle(mixed), self.settle(full))
        clear = todos()
        self.assertEqual(self.settle([*mixed, clear, delta(clear, "d", second), *edit("later")]),
                         self.settle([*full, clear, todos(second), *edit("later")]))

    def test_delta_rejects_broken_links_and_partial_updates(self) -> None:
        task = {"id": 1, "subject": "fix", "status": "in_progress", "anchor": "make check"}
        start = todos(task)
        waiting = {**task, "metadata": {"waitsOn": "CI"}}
        change = delta(start, "a", waiting)
        branch = [start, *edit("e")]
        expected = self.settle(branch)
        self.assertIsNotNone(expected["result"])
        moved = {"moveId": "12345678-1234-4123-8123-123456789abc", "from": "one", "to": "two",
                 "at": "2026-12-12T00:00:00.000Z", "status": "in_progress"}
        with self.subTest(link="self"):
            self.assertEqual(self.settle([*branch, delta(start, start["id"], waiting)]), expected)
        for bad in ({"base": "sibling"}, {"changes": [waiting, {"id": 2}]}, {"changes": [waiting, waiting]},
                    {"changes": [{**waiting, "moved": moved}]}, {"nextId": 1},
                    {"nextId": 0}, {"sessionId": None}, {"parent": {}}, {"receivedMoves": [1]}):
            with self.subTest(bad=bad):
                invalid = {**change, "data": {**change["data"], **bad}}
                self.assertEqual(self.settle([*branch, invalid, delta(invalid, "b", waiting)]), expected)
        self.assertIsNone(self.notice([*branch, change, delta(start, "stale", task)]))

    def test_delta_depth_resets_only_at_checkpoint(self) -> None:
        task = {"id": 1, "subject": "fix", "status": "in_progress", "anchor": "make check"}
        branch = [todos(task)]
        for index in range(31):
            branch.append(delta(branch[-1], str(index), {**task, "subject": str(index)}))
        waiting = {**task, "metadata": {"waitsOn": "CI"}}
        branch.extend([delta(branch[-1], "overflow", waiting), *edit("e")])
        self.assertIsNotNone(self.notice(branch))
        reset = {**todos(task), "id": "reset"}
        self.assertIsNone(self.notice([*branch, reset, delta(reset, "after", waiting)]))

    def test_it_registers_no_tool_and_listens_at_settle(self):
        out = self.settle([])
        self.assertEqual(out["tools"], [])
        self.assertIn("agent_before_settle", out["events"])

    def test_no_change_means_no_notice(self):
        branch = [say("Anchor: `pytest -q`"), *bash("b1", "git status"), call("read", "r1", path="a.py"), result("read", "r1")]
        self.assertIsNone(self.notice(branch))

    def test_an_edit_without_an_anchor_line_is_named(self):
        notice = self.notice([*loop(), say("Fixing it."), *edit("e1")])
        self.assertIn("Anchor:", notice)

    def test_a_session_that_never_started_the_loop_owes_no_anchor(self):
        for path in ("src/app.py", "docs/post.md"):
            with self.subTest(path=path):
                self.assertIsNone(self.notice([user("Tighten this paragraph."), *edit("e1", path)]))
        self.assertIsNone(self.notice([*loop("/home/me/.agents/skills/weihung-voice/SKILL.md"), *edit("e1")]), "another package's skill starts no loop")
        self.assertIsNone(self.notice([*loop(), *edit("e1")][1:]), "a read call with no result starts no loop")
        for path in ("/opt/pi/node_modules/pi-anchorloop/skills/anchorloop/SKILL.md", "C:\\pi\\skills\\writing\\SKILL.md"):
            with self.subTest(path=path):
                self.assertIn("Anchor:", self.notice([*loop(path), *edit("e1", "docs/post.md")]))
        task = {"id": 1, "subject": "fix", "status": "in_progress"}
        self.assertIn("under #1", self.notice([todos(task), *edit("e1")]), "a todo's changes are judged as before")
        self.assertIn("Anchor:", self.notice([todos({**task, "status": "pending", "anchor": "make check"}), *edit("e1")]), "a todo with an anchor starts the loop")

    def test_a_passing_anchor_run_after_the_last_edit_is_quiet(self):
        branch = [say("Plan.\nAnchor: `pytest -q tests/test_app.py`"), *edit("e1"), *bash("b1", "uv run  pytest -q tests/test_app.py")]
        self.assertIsNone(self.notice(branch))

    def test_an_edit_after_the_passing_run_is_named(self):
        branch = [say("Anchor: `pytest -q`"), *edit("e1"), *bash("b1", "pytest -q"), *edit("e2", "src/other.py")]
        notice = self.notice(branch)
        self.assertIn("`pytest -q`", notice)

    def test_a_failing_last_run_is_named(self):
        branch = [say("Anchor: `pytest -q`"), *edit("e1"), *bash("b1", "pytest -q", ok=False)]
        self.assertIn("`pytest -q`", self.notice(branch))

    def test_every_backticked_check_must_pass(self):
        branch = [say("**Anchor:** `npm test` and `npm run lint`"), *edit("e1"), *bash("b1", "npm test")]
        notice = self.notice(branch)
        self.assertIn("`npm run lint`", notice)
        self.assertNotIn("`npm test`", notice)

    def test_a_later_anchor_line_replaces_the_earlier_one(self):
        branch = [say("Anchor: `pytest -q`"), *edit("e1"), say("Anchor: `make check`"), *bash("b1", "make check")]
        self.assertIsNone(self.notice(branch))

    def test_an_anchor_without_a_command_is_not_judged(self):
        branch = [say("Anchor: the reviewer's verdict on the diff"), *edit("e1")]
        self.assertIsNone(self.notice(branch))

    def test_a_todo_metadata_anchor_counts(self):
        branch = [call("todo", "t1", action="create", subject="fix", metadata={"anchor": "go test ./..."}), result("todo", "t1"),
                  *edit("e1"), *bash("b1", "cd svc && go test ./...")]
        self.assertIsNone(self.notice(branch))
        self.assertIn("`go test ./...`", self.notice([*branch, *edit("e2")]))

    def test_ledger_anchor_requires_a_real_run(self):
        for args in ({"anchor": "make check"}, {"tasks": [{"anchor": "old"}, {"anchor": "make check"}, {"anchor": " "}]},
                     {"tasks": [{"anchor": "old"}, {"metadata": {"anchor": "make check"}}]}):
            with self.subTest(args=args):
                branch = [call("todo", "t", action="create", **args), *edit("e")]
                self.assertIn("`make check`", self.notice(branch))
                self.assertIsNone(self.notice([*branch, *bash("b", "make check")]))

    def test_evidence_handoff_uses_real_results_and_the_current_task(self) -> None:
        task = {"id": 7, "subject": "check", "status": "in_progress", "anchor": "make check",
                "evidence": [{"command": "make check", "result": "pass", "at": "2026-01-01T00:00:00.000Z"}]}
        snapshot = {"type": "custom", "customType": "todo/v1", "data": {"v": 1, "tasks": [task], "nextId": 8}}
        branch = [call("todo", "t", action="update", id=7, anchor="make check"), snapshot, result("todo", "t"), *edit("e")]
        missing = self.settle(branch)["result"]["entries"][0]
        self.assertNotIn("evidence", missing["content"])
        passed = [*branch, missing, *bash("b", "make check")]
        line = self.notice(passed)
        self.assertIsNotNone(line)
        for token in ("todo update", "#7", "evidence", "command", "sha", '"pass"'):
            self.assertIn(token, line)
        self.assertIsNone(self.settle(passed, ledger=False)["result"])
        for command in ("echo make check", "make check || true"):
            self.assertIsNone(self.notice([*branch, *bash("b", command)]))
        reminder = self.settle(passed)["result"]["entries"][0]
        self.assertIsNone(self.notice([*passed, reminder]))
        self.assertIn("#7", self.notice([*passed, say("Anchor: `make check`")]), "a stated anchor is the session's; #7 keeps its own")
        empty = {**snapshot, "data": {"v": 1, "tasks": [], "nextId": 1}}
        self.assertIn("Anchor:", self.notice([*branch, empty, snapshot]), "after a clear the change is the session's, and the reused id is another todo")
        self.assertIsNone(self.notice([say("Anchor: `make check`"), *passed, empty, snapshot]), "the run after the change covers it")

    def test_batch_handoff_names_the_anchored_item_in_progress(self) -> None:
        items = [{"subject": "one", "anchor": "make check"}, {"subject": "two", "metadata": {"anchor": "make check"}}, {"subject": "three"}]
        tasks = [{**item, "id": i, "status": "in_progress" if i == 2 else "pending"} for i, item in enumerate(items, 1)]
        snapshot = {"type": "custom", "customType": "todo/v1", "data": {"v": 1, "tasks": tasks, "nextId": 4}}
        branch = [call("todo", "t", action="create", tasks=items), snapshot, result("todo", "t"), *edit("e")]
        self.assertIn("#2", self.notice([*branch, *bash("b", "cd svc && make check")]))
        rejected = [call("todo", "u", action="update", id=2, evidence=[{"command": "make check", "result": "pass"}]), result("todo", "u", is_error=True)]
        self.assertIn("#2", self.notice([*branch, *bash("b", "make check"), *rejected]), "a rejected call records no evidence")

    def test_a_failed_edit_is_not_a_change(self):
        branch = [say("Anchor: `pytest -q`"), *bash("b1", "pytest -q"), call("edit", "e1", path="a.py"), result("edit", "e1", is_error=True)]
        self.assertIsNone(self.notice(branch))

    def test_the_notice_is_not_repeated_for_the_same_change(self):
        branch = [say("Anchor: `pytest -q`"), *edit("e1")]
        first = self.settle(branch)["result"]["entries"][0]
        self.assertIsNone(self.notice([*branch, {"type": "custom_message", **first}]))

    def test_after_a_notice_it_stays_quiet_until_the_todo_list_changes(self):
        snapshot = todos({"id": 1, "subject": "fix", "status": "in_progress"})
        branch = [say("Anchor: `pytest -q`"), snapshot, *edit("e1")]
        first = self.settle(branch)["result"]["entries"][0]
        kept_going = [*branch, first, *edit("e2"), *bash("b1", "git status")]
        self.assertIsNone(self.notice(kept_going), "a later change alone does not bring the reminder back")
        self.assertIn("`pytest -q`", self.notice([*kept_going, todos({"id": 1, "subject": "fix", "status": "in_progress", "activeForm": "retrying"})]))
        self.assertIsNone(self.notice([*kept_going, *bash("b2", "pytest -q"), todos({"id": 1, "subject": "fix", "status": "completed"})]))

    def test_a_todo_completed_without_a_run_after_the_last_change_is_still_flagged(self):
        snapshot = todos({"id": 1, "subject": "fix", "status": "in_progress", "anchor": "make check", "metadata": {"waitsOn": "CI"}})
        branch = [call("todo", "t", action="create", subject="fix", anchor="make check"), snapshot, result("todo", "t"), *edit("e1")]
        self.assertIsNone(self.notice(branch), "the anchored todo waits")
        done = [*branch, call("todo", "u", action="update", id=1, status="completed"), todos({"id": 1, "subject": "fix", "status": "completed", "anchor": "make check"}), result("todo", "u")]
        self.assertIn("`make check`", self.notice(done))

    def test_completing_a_todo_after_a_notice_for_the_same_change_is_flagged(self):
        branch = [call("todo", "t", action="create", subject="fix", anchor="make check"), todos({"id": 1, "subject": "fix", "status": "in_progress", "anchor": "make check"}), result("todo", "t"), *edit("e1")]
        first = self.settle(branch)["result"]["entries"][0]
        done = [*branch, first, call("todo", "u", action="update", id=1, status="completed"),
                todos({"id": 1, "subject": "fix", "status": "completed", "anchor": "make check"}), result("todo", "u")]
        self.assertIn("`make check`", self.notice(done))
        again = self.settle(done)["result"]["entries"][0]
        self.assertIsNone(self.notice([*done, again]), "one notice per todo list state")

    def test_a_todo_completed_after_the_change_outranks_a_waiting_todo_in_progress(self):
        a = {"id": 1, "subject": "fix", "status": "in_progress"}
        b = {"id": 2, "subject": "deploy", "status": "pending", "metadata": {"waitsOn": "CI"}}
        branch = [say("Anchor: `make check`"), todos(a, b), *edit("e1"),
                  todos({**a, "status": "completed"}, {**b, "status": "in_progress"})]
        self.assertIn("`make check`", self.notice(branch))
        self.assertIsNone(self.notice([*branch, *bash("b1", "make check")]))
        earlier = [say("Anchor: `make check`"), todos(a, b), todos({**a, "status": "completed"}, {**b, "status": "in_progress"}), *edit("e1")]
        self.assertIsNone(self.notice(earlier), "a completion before the last change leaves the wait in force")

    def test_until_follows_the_ledger_date_rule(self):
        anchored = lambda until: [say("Anchor: `make check`"), todos({"id": 1, "subject": "x", "status": "in_progress", "metadata": {"until": until}}), *edit("e1")]
        for until in ("2099-02-30T09:00:00Z", "2099-12-01 09:00:00Z", "2099-12-01t09:00Z", "2099-12-01T24:00Z"):
            with self.subTest(until=until):
                self.assertIn("`make check`", self.notice(anchored(until)))
        for until in ("2099-12-01", "2099-12-01T09:00", "2099-12-01T09:00+0800"):
            with self.subTest(until=until):
                self.assertIsNone(self.notice(anchored(until)))

    def test_an_sb_check_spec_waits_on_its_own_todo(self):
        spec = {"sb": {"spec": {"check": {"run": "make check"}}}}
        owner = lambda metadata, status="in_progress": {"id": 1, "subject": "ship", "status": status, "metadata": {**spec, **metadata}}
        other = lambda metadata: {"id": 2, "subject": "other", "status": "in_progress", "metadata": metadata}
        branch = lambda *tasks: [call("todo", "t", action="create", subject="ship", metadata=spec), todos(*tasks), result("todo", "t"), *edit("e1")]
        self.assertIsNone(self.notice(branch(owner({"waitsOn": "CI"}), other({}))), "its todo waits, another one in progress does not matter")
        self.assertIn("`make check`", self.notice(branch(owner({}), other({"waitsOn": "boss"}))))
        closed = [*branch(owner({}), other({"waitsOn": "boss"})), todos(owner({}, "completed"), other({"waitsOn": "boss"}))]
        self.assertIn("`make check`", self.notice(closed), "closing it unchecked is named")
        self.assertIsNone(self.notice(branch(owner({}, "completed"), other({"waitsOn": "boss"}))), "an edit after it closed is the waiting todo's")

    def test_a_waiting_todo_is_not_reminded(self):
        anchored = lambda task: [call("todo", "t", action="create", subject="install", anchor="make check"), todos(task), result("todo", "t"), *edit("e1")]
        base = {"id": 1, "subject": "install", "status": "in_progress", "anchor": "make check"}
        for metadata in ({"waitsOn": "trains to end"}, {"until": "2099-12-01T18:00:00+08:00"}, {"waitsOn": "boss", "until": "2001-01-01"}):
            with self.subTest(metadata=metadata):
                self.assertIsNone(self.notice(anchored({**base, "metadata": metadata})))
        for metadata in ({}, {"waitsOn": "  "}, {"until": "2001-01-01T00:00:00Z"}, {"until": "Dec 1 2099"}):
            with self.subTest(metadata=metadata):
                self.assertIn("`make check`", self.notice(anchored({**base, "metadata": metadata})))
        waiting = {"id": 2, "subject": "deploy", "status": "in_progress", "metadata": {"waitsOn": "CI"}}
        stated = [say("Anchor: `make check`"), todos(waiting), *edit("e1")]
        self.assertIsNone(self.notice(stated), "a stated anchor whose work all waits is not reminded")
        self.assertIn("`make check`", self.notice([say("Anchor: `make check`"), todos(waiting, base), *edit("e1")]))

    def test_labelled_check_lines_count_as_the_anchor(self):
        for line in ("Gates: `make check`", "**Checks:** `make check`", "## Verify: `make check`", "Done when: `make check` passes",
                     "驗證：`make check`", "- Reality anchor: `make check`"):
            with self.subTest(line=line):
                branch = [say(line), *edit("e1")]
                self.assertIn("`make check`", self.notice(branch))
                self.assertIsNone(self.notice([*branch, *bash("b1", "make check")]))

    def test_the_brief_states_the_anchor(self):
        for content in ("Fix the parser.\nAnchor: `make check`", [{"type": "text", "text": "Fix it.\nGates: `make check`"}]):
            with self.subTest(content=content):
                branch = [user(content), *edit("e1")]
                self.assertIn("`make check`", self.notice(branch))
                self.assertIsNone(self.notice([*branch, *bash("b1", "make check")]))
        later = [user("Fix it."), user("Anchor: `make check`"), *edit("e1")]
        self.assertIn("Anchor:", self.notice([*loop(), *later]))

    def test_an_sb_check_spec_counts_as_the_anchor(self):
        spec = {"sb": {"spec": {"check": {"run": "make check"}}}}
        branch = [call("todo", "t1", action="create", subject="fix", metadata=spec), result("todo", "t1"), *edit("e1")]
        self.assertIn("`make check`", self.notice(branch))
        self.assertIsNone(self.notice([*branch, *bash("b1", "make check")]))

    def test_a_monitor_run_counts_by_its_exit_code(self):
        branch = [say("Anchor: `make check`"), *edit("e1"), *monitor("m1", "make check", "3")]
        self.assertIn("`make check`", self.notice(branch))
        self.assertIsNone(self.notice([*branch, outcome("3", 0)]))
        self.assertIn("`make check`", self.notice([*branch, outcome("3", 1)]))
        digest = {**outcome("3", 0), "details": {"notifications": [{"monitorOutcome": {"monitorId": "3", "exitCode": 0}}]}}
        self.assertIsNone(self.notice([*branch, digest]))

    def test_passing_evidence_after_the_last_change_counts(self):
        record = [call("todo", "t2", action="update", id=1, evidence=[{"command": "make check", "result": "pass"}]), result("todo", "t2")]
        anchored = [say("Anchor: `make check`"), *edit("e1")]
        self.assertIsNone(self.notice([*anchored, *record]))
        self.assertIsNone(self.notice([say("Fixing it."), *edit("e1"), *record]))
        self.assertIn("`make check`", self.notice([*anchored, *record, *edit("e2")]))
        failed = [call("todo", "t3", action="update", id=1, evidence=[{"command": "make check", "result": "fail"}]), result("todo", "t3")]
        self.assertIn("`make check`", self.notice([*anchored, *failed]))

    def test_prose_edits_after_the_check_do_not_rearm_it(self):
        branch = [say("Anchor: `make check`"), *edit("e1"), *bash("b1", "make check"), *edit("e2", "README.md"), *edit("e3", "notes/run.txt")]
        self.assertIsNone(self.notice(branch))
        self.assertIn("`make check`", self.notice([say("Anchor: `make check`"), *edit("e1", "docs/guide.md")]))

    def test_it_still_fires_when_nothing_was_stated(self):
        self.assertIn("Anchor:", self.notice([user("Fix the parser."), *loop(), say("Done: the parser is fixed."), *edit("e1"), *bash("b1", "make check")]))

    def test_it_still_fires_when_the_anchor_failed_after_the_last_change(self):
        record = [call("todo", "t2", action="update", id=1, evidence=[{"command": "make check", "result": "pass"}]), result("todo", "t2")]
        branch = [user("Gates: `make check`"), *edit("e1"), *record, *bash("b1", "make check", ok=False)]
        self.assertIn("`make check`", self.notice(branch))
        self.assertIn("`make check`", self.notice([say("驗證：`make check`"), *edit("e1"), *monitor("m1", "make check", "4"), outcome("4", 2)]))

    def test_a_labelled_line_without_a_command_does_not_replace_the_anchor(self):
        for line in ("Summary.\nVerification: not run yet.", "**Checks:** reviewed the diff by eye", "檢查：稍後再跑"):
            with self.subTest(line=line):
                self.assertIn("`pytest -q`", self.notice([say("Anchor: `pytest -q`"), *edit("e1"), say(line)]))
        self.assertIn("Anchor:", self.notice([user("Fix the bug.\nVerify: the user confirms in the browser"), *loop(), *edit("e1")]))
        spec = {"sb": {"spec": {"check": {"run": 3}}}}
        self.assertIn("Anchor:", self.notice([*loop(), call("todo", "t1", action="create", subject="x", metadata=spec), result("todo", "t1"), *edit("e1")]))

    def test_evidence_for_another_command_does_not_pass_the_anchor(self):
        record = [call("todo", "t2", action="update", id=1, evidence=[{"command": "ls", "result": "pass"}]), result("todo", "t2")]
        branch = [say("Anchor: `pytest -q`"), *edit("e1"), *bash("b1", "pytest -q", ok=False), *record]
        self.assertIn("`pytest -q`", self.notice(branch))

    def test_it_still_fires_when_no_check_ran_after_a_code_change(self):
        branch = [say("Checks: `make check`"), *edit("e1", "README.md"), *bash("b1", "make check"), *edit("e2", "src/app.py"), *edit("e3", "CHANGELOG.md")]
        self.assertIn("`make check`", self.notice(branch))
        self.assertIn("`make check`", self.notice([say("Verify: `make check`"), *edit("e1"), *monitor("m1", "make check", "5")]))

    def deliver(self, branch: list[dict]) -> tuple[list[dict], str | None]:
        """Settles once: the branch with the guard's line appended as pi records it, and that line."""
        out = self.settle(branch)["result"]
        return ([*branch, out["entries"][-1]] if out else branch), self.line(out)

    def test_a_standalone_edit_without_a_check_is_named_once(self):
        for brief, expected in (("Fix the parser.\nAnchor: `pytest -q`", "`pytest -q`"), ("Fix the parser.", "Anchor:")):
            with self.subTest(brief=brief):
                branch, line = self.deliver([user(brief), *loop(), *edit("e1"), *bash("b1", "git diff")])
                self.assertIn(expected, line)
                self.assertIsNone(self.deliver([*branch, *edit("e2"), *bash("b2", "git status")])[1])

    def test_a_dispatch_main_is_not_judged_for_old_or_child_work(self):
        branch, line = self.deliver([user("You coordinate the box."), *loop(), *edit("e1", "/Users/me/Downloads/cleanup-branches.sh"),
                                     *bash("b1", "sh -n ~/Downloads/cleanup-branches.sh")])
        self.assertIn("Anchor:", line, "the session's own unchecked edit is named once")
        herdr = {"herdr": {"name": "sb-fix", "runs": [{"name": "sb-fix", "id": "r1"}]}}
        fix = {"id": 122, "subject": "fix sb", "status": "pending", "anchor": "npm test"}
        bound = {**fix, "status": "in_progress", "owner": "sb-fix", "metadata": herdr}
        plan = {"id": 107, "subject": "flow templates", "status": "pending", "anchor": "Design page scratch/flow-templates/design.md is open for the boss; slice 1 lands"}
        passed = {**bound, "evidence": [{"command": "npm test", "result": "pass", "ref": "child:sb-fix"}]}
        steps = [[call("todo", "t1", action="create", subject="fix sb", anchor="npm test"), todos(fix), result("todo", "t1")],
                 [*edit("e2", "scratch/briefs/sb-fix.md"), call("subagent", "s1", agent="worker", item="01a217e6#122"), result("subagent", "s1"), todos(bound)],
                 [call("todo", "t2", action="create", subject="flow templates", anchor=plan["anchor"]), todos(bound, plan), result("todo", "t2")],
                 [call("todo", "t3", action="update", id=122, evidence=passed["evidence"]), todos(passed, plan), result("todo", "t3")],
                 [todos({**passed, "status": "completed"}, {**plan, "status": "in_progress"})]]
        for i, step in enumerate(steps):
            branch, line = self.deliver([*branch, *step])
            self.assertIsNone(line, f"step {i}")

    def test_a_reviewer_or_planner_writing_its_report_gets_no_notice(self):
        for brief, path in (("Review fix/x at abc123.\nReality anchor: `uv run pytest -q`", "scratch/box-reviews/rev5303.md"),
                            ("Review fix/x.\nReality anchor: `uv run pytest -q`", "reviews/rev5303.txt"),
                            ("Plan the split.", "/tmp/plan-split.md"), ("Plan the split.", "/Users/me/.pi/agent/plans/split.md")):
            with self.subTest(path=path):
                self.assertIsNone(self.notice([user(brief), *bash("b1", "git diff"), *edit("e1", path)]))
        coded = [user("Fix it.\nAnchor: `make check`"), *edit("e1"), *edit("e2", "scratch/report.md")]
        self.assertIn("`make check`", self.notice(coded), "a code edit still needs its check")

    def test_a_later_failing_evidence_row_supersedes_a_pass(self):
        def record(call_id: str, *results: str) -> list[dict]:
            rows = [{"command": "make check", "result": r} for r in results]
            return [call("todo", call_id, action="update", id=1, evidence=rows), result("todo", call_id)]
        anchored = [say("Anchor: `make check`"), *edit("e1")]
        self.assertIn("`make check`", self.notice([*anchored, *record("t1", "pass"), *record("t2", "fail")]))
        self.assertIn("`make check`", self.notice([*anchored, *record("t1", "pass", "fail")]))
        self.assertIsNone(self.notice([*anchored, *record("t1", "fail"), *record("t2", "pass")]))
        self.assertIn("Anchor:", self.notice([*loop(), say("Fixing it."), *edit("e1"), *record("t1", "pass"), *record("t2", "fail")]))

    def test_a_prose_anchor_asks_once_for_evidence(self):
        task = {"id": 3, "subject": "design", "status": "in_progress", "anchor": "Design page is open for the boss, with a recommendation"}
        other = {"id": 4, "subject": "other", "status": "pending"}
        branch, line = self.deliver([call("todo", "t", action="create", subject="design", anchor=task["anchor"]), todos(task, other), result("todo", "t"),
                                     *edit("e1", "site/page.html")])
        for token in ("#3", "evidence"):
            self.assertIn(token, line)
        for step in ([todos(task, {**other, "status": "in_progress"})], [todos({**task, "activeForm": "drafting"}, other)], edit("e2", "site/page.css")):
            branch, line = self.deliver([*branch, *step])
            self.assertIsNone(line)
        record = [call("todo", "u", action="update", id=3, evidence=[{"command": "boss saw the page", "result": "pass"}]), result("todo", "u")]
        branch, line = self.deliver([*branch, *record])
        self.assertIsNone(line)
        self.assertIn("#3", self.notice([*branch, *edit("e3", "site/page.css")]), "a change after the evidence starts a new stretch")

    def test_an_edit_counts_toward_the_todo_in_progress(self):
        one = {"id": 1, "subject": "fix", "status": "in_progress", "anchor": "make check"}
        two = {"id": 2, "subject": "docs", "status": "pending", "anchor": "npm test"}
        branch = [todos(one, two), *edit("e1"), *bash("b1", "make check"), call("todo", "r", action="update", id=1, evidence=[{"command": "make check", "result": "pass"}]),
                  result("todo", "r"), call("todo", "u", action="update", id=2, status="in_progress", anchor="npm test"),
                  todos({**one, "status": "completed"}, {**two, "status": "in_progress"}), result("todo", "u")]
        self.assertIsNone(self.notice(branch), "#2's anchor does not judge #1's edit")
        line = self.notice([*branch, *edit("e2", "src/docs.py")])
        self.assertIn("`npm test`", line)
        self.assertNotIn("make check", line)

    def test_a_closed_todo_stops_asking(self):
        task = {"id": 1, "subject": "fix", "status": "in_progress", "anchor": "make check"}
        other = {"id": 2, "subject": "next", "status": "pending"}
        branch, line = self.deliver([call("todo", "t", action="create", subject="fix", anchor="make check"), todos(task, other), result("todo", "t"), *edit("e1")])
        self.assertIn("`make check`", line)
        branch, line = self.deliver([*branch, todos({**task, "status": "completed"}, other)])
        self.assertIn("`make check`", line, "closing it unchecked is named once")
        for step in (todos({**task, "status": "completed"}, {**other, "status": "in_progress"}),
                     todos({**task, "status": "completed", "activeForm": "done"}, {**other, "status": "completed"})):
            branch, line = self.deliver([*branch, step])
            self.assertIsNone(line)
        deleted = self.notice([say("Anchor: `make check`"), todos(task, other), *edit("e1"), todos({**task, "status": "deleted"}, other)])
        self.assertIn("`make check`", deleted, "a deleted todo's change is the session's")
        self.assertNotIn("#1", deleted, "the deleted todo is not named")

    def test_a_todo_handed_over_to_a_train_closes_without_a_notice(self) -> None:
        task = {"id": 1, "uid": "t_abcdefghij", "subject": "fix", "status": "in_progress", "anchor": "make check"}
        over = {**task, "status": "completed", "handedOver": {"to": "car:817d7ebf1", "receipt": "received", "line": "train 1224ha", "at": "2026-12-24T00:14:00.000Z"}}
        link = {"link": "car:817d7ebf1", "at": "2026-12-24T01:30:00.000Z"}
        work = [todos(task), *edit("e1")]
        self.assertIsNone(self.notice([*work, todos(over)]))
        self.assertIsNone(self.notice([*work, *bash("b1", "make check"), todos(over)]), "nor is it asked for evidence")
        self.assertIsNone(self.notice([*work, todos(over), todos({**over, "settled": [{**link, "line": "landed"}]})]), "landing keeps it handed over")
        self.assertIsNone(self.notice([*work, delta(work[0], "d1", over)]))
        self.assertIn("under #1", self.notice([*work, todos({**task, "status": "completed"})]), "an agent's own closing still needs the run")
        back = {**task, "returned": [{**link, "reason": "gate red"}]}
        self.assertIn("under #1", self.notice([*work, todos(over), todos(back)]), "a returned car is the session's again")
        self.assertIn("under #1", self.notice([*work, todos(over), todos(back), todos({**back, "status": "completed"})]))
        waiting = {"id": 2, "subject": "wait", "status": "in_progress", "metadata": {"waitsOn": "CI"}}
        aside = [*loop(), *edit("e0"), todos(task, waiting)]
        self.assertIsNone(self.notice([*aside, todos(over, waiting)]), "a hand-over is no completion that ends the session's wait")

    def test_a_handed_over_todo_leaves_the_list_without_a_notice(self) -> None:
        task = {"id": 1, "uid": "t_abcdefghij", "subject": "fix", "status": "in_progress", "anchor": "make check"}
        over = {**task, "status": "completed", "handedOver": {"to": "car:817d7ebf1", "receipt": "received", "line": "train 1224ha", "at": "2026-12-24T00:14:00.000Z"}}
        work = [todos(task), *edit("e1"), todos(over)]
        other = {**task, "uid": "t_klmnopqrst", "status": "pending"}
        for name, after in {"cleared": todos(), "deleted": todos({**over, "status": "deleted"}), "id reused": todos(other)}.items():
            with self.subTest(name):
                self.assertIsNone(self.notice([*work, after]))
        self.assertIsNotNone(self.notice([*work, todos(task), todos()]), "a returned car's changes become the session's")
        self.assertIsNotNone(self.notice([*work, todos(), *edit("e2")]), "a later change is the session's")

    def test_an_imported_hand_over_is_no_receipt(self) -> None:
        task = {"id": 1, "uid": "t_abcdefghij", "subject": "fix", "status": "in_progress", "anchor": "make check"}
        over = {**task, "status": "completed", "handedOver": {"to": "car:817d7ebf1", "receipt": "received", "line": "train 1224ha", "at": "2026-12-24T00:14:00.000Z"}}
        work = [todos(task), *edit("e1")]
        load = [call("todo", "i1", action="import", path="list.json"), todos(over), result("todo", "i1")]
        self.assertIn("under #1", self.notice([*work, *load]))
        self.assertIsNotNone(self.notice([*work, todos(), *load]), "a cleared list")
        self.assertIsNotNone(self.notice([*work, todos(), todos(over)]), "an import by event has no call")
        self.assertIsNone(self.notice([todos(), load[0], load[2], *work, todos(over)]), "a finished import doubts no later receipt")

    def test_a_change_after_a_pass_starts_a_new_stretch_with_the_ledger(self):
        branch, line = self.deliver([say("Anchor: `make check`"), todos({"id": 1, "subject": "later", "status": "pending"}), *edit("e1")])
        self.assertIn("`make check`", line)
        branch, line = self.deliver([*branch, *bash("b1", "make check"), *edit("e2")])
        self.assertIn("`make check`", line)
        legacy = {"type": "custom_message", "customType": "anchorloop-close-guard", "content": "old", "details": {"change": "r-e1"}}
        self.assertIsNone(self.notice([say("Anchor: `make check`"), *edit("e1"), legacy]), "a notice from before scopes still counts")

    def test_a_report_is_a_prose_file_outside_the_repository_or_under_scratch_tmp_or_reviews(self):
        anchored = lambda path: [user("Fix it.\nAnchor: `make check`"), *edit("e1", path)]
        for path in ("/tmp/x.md", "~/Downloads/x.md", str(Path.home() / "Downloads" / "x.txt"), "tmp/notes.md", "docs/reviews/r1.md", str(REPO / "scratch" / "a.md")):
            with self.subTest(path=path):
                self.assertIsNone(self.notice(anchored(path)))
        for path in ("README.md", "AGENTS.md", "CLAUDE.md", str(REPO / "README.zh-TW.md"), "docs/guide.md", "notes/run.txt"):
            with self.subTest(path=path):
                self.assertIn("`make check`", self.notice(anchored(path)), "a deliverable in the repository is a prose change")
        self.assertIn("`make check`", self.notice(anchored("/tmp/fix.py")), "code outside the repository is still a change")
        self.assertIsNone(self.notice([*anchored("src/app.py"), *bash("b1", "make check"), *edit("e2", "README.md")]), "code outranks later prose")

    def test_env_a_no_ledger_and_no_todo_tool_behaves_as_3_6_0(self):
        for brief, expected in (("Fix the parser.\nAnchor: `pytest -q`", "`pytest -q`"), ("Fix the parser.", "Anchor:")):
            with self.subTest(brief=brief):
                branch = [user(brief), *loop(), *edit("e1"), *bash("b1", "git diff")]
                out = self.settle(branch, ledger=False, todo=False)["result"]
                self.assertIn(expected, self.line(out), "the parent's own unchecked code edit is named")
                for later in (edit("e2"), [*bash("b2", "pytest -q"), *edit("e3")]):
                    self.assertIsNone(self.settle([*branch, out["entries"][-1], *later], ledger=False, todo=False)["result"], "one line per session, as in 3.6.0")
        self.assertIsNone(self.settle([say("Anchor: `pytest -q`"), *edit("e1"), *bash("b1", "pytest -q")], ledger=False, todo=False)["result"])

    def test_env_b_the_ledger_without_sb(self):
        task = {"id": 1, "subject": "fix", "status": "in_progress", "anchor": "make check"}
        own = [call("todo", "t", action="create", subject="fix", anchor="make check"), todos(task), result("todo", "t"), *edit("e1")]
        self.assertIn("`make check` after the last change under #1", self.notice(own))
        self.assertIn("todo update on #1", self.notice([*own, *bash("b1", "make check")]))
        self.assertIn("`make check`", self.notice([say("Anchor: `make check`"), todos({**task, "status": "pending"}), *edit("e1")]))
        self.assertIn("Anchor:", self.notice([todos({**task, "status": "pending"}), *edit("e1")]))

    def test_env_c_the_ledger_with_a_non_sb_subagent(self):
        task = {"id": 1, "subject": "fix", "status": "in_progress", "anchor": "make check", "owner": "helper"}
        reported = [{"command": "make check", "result": "pass", "ref": "run:helper"}]
        branch = [todos(task), call("Task", "k1", prompt="Fix it."), result("Task", "k1", text="Done; make check passes."),
                  call("todo", "r", action="update", id=1, evidence=reported), todos({**task, "evidence": reported}), result("todo", "r"), *edit("e1")]
        self.assertIn("`make check` after the last change under #1", self.notice(branch), "a child with no ledger binding or child: ref leaves the edit with #1")
        self.assertIn("`make check`", self.notice([say("Anchor: `make check`"), todos({**task, "status": "completed"}), *edit("e2")]))

    def test_env_d_sb_a_parent_edit_beside_a_child_todo_is_the_session_s(self):
        child = {"id": 5, "subject": "fix", "status": "in_progress", "anchor": "npm test", "owner": "w1", "metadata": {"herdr": {"name": "w1"}}}
        mine = {"id": 6, "subject": "docs", "status": "in_progress", "anchor": "make docs"}
        line = self.notice([say("Anchor: `make check`"), todos(child), *edit("e1")])
        self.assertIn("`make check`", line)
        self.assertNotIn("npm test", line)
        both = self.notice([say("Anchor: `make check`"), todos(child), *edit("e1"), todos(child, mine), *edit("e2", "docs/x.py")])
        self.assertIn("`make docs`", both)
        self.assertIn("Also: changes outside a todo.", both)

    def test_env_d_sb_child_evidence_never_covers_the_parent_s_change(self):
        herdr = {"herdr": {"name": "w1", "runs": [{"name": "w1", "id": "r1"}]}}
        child = {"id": 5, "subject": "fix", "status": "in_progress", "anchor": "npm test", "owner": "w1", "metadata": herdr}
        mine = {"id": 1, "subject": "mine", "status": "pending", "anchor": "make check"}
        record = lambda task, row: [call("todo", "r", action="update", id=task, evidence=[row]), result("todo", "r")]
        s1 = [todos(child, mine), *edit("e1")]
        for row in ({"command": "npm test", "result": "pass", "ref": "child:w1"}, {"command": "npm test", "result": "pass"}):
            with self.subTest(case="S1", row=row):
                self.assertIn("Anchor:", self.notice([*s1, *record(5, row)]), "a child's pass on its todo does not cover the parent's edit")
        scout = {"command": "scout read", "result": "pass", "ref": "child:scout"}
        own = {"id": 1, "subject": "fix", "status": "in_progress", "anchor": "make check", "evidence": [scout]}
        line = self.notice([todos(own), *edit("e1"), *record(1, {**scout, "command": "scout read 2"})])
        self.assertIn("`make check` after the last change under #1", line, "S2: a scout's child: row leaves #1 the parent's")
        took = {"id": 5, "subject": "fix", "status": "in_progress", "anchor": "make check", "metadata": herdr}
        line = self.notice([todos(took), *edit("e1"), *record(5, {"command": "child report read", "result": "pass", "ref": "child:w1"})])
        self.assertIn("`make check` after the last change under #5", line, "S5: once its owner is no longer the bound child, the parent works #5")
        line = self.notice([say("Anchor: `make check`"), todos(child), *edit("e1"), *record(5, {"command": "make check", "result": "pass", "ref": "child:w1"})])
        self.assertIn("`make check`", line, "a child's row naming the session's check does not cover the parent's edit")

    def test_a_deleted_or_cleared_todo_s_changes_are_judged_by_the_session(self):
        task = {"id": 1, "subject": "fix", "status": "in_progress", "anchor": "make check"}
        create = [call("todo", "t", action="create", subject="fix", anchor="make check"), todos(task), result("todo", "t")]
        self.assertIn("Anchor:", self.notice([*create, *edit("e1"), todos({**task, "status": "deleted"})]), "S3")
        for gone in (todos({**task, "status": "deleted"}), todos()):
            with self.subTest(gone=gone["data"]["tasks"]):
                line = self.notice([say("Anchor: `make check`"), todos(task), *edit("e1"), gone])
                self.assertIn("`make check` after the last change.", line, "S3b, S3c")
                self.assertIsNone(self.notice([say("Anchor: `make check`"), todos(task), *edit("e1"), gone, *bash("b1", "make check")]))

    def test_a_command_todo_anchor_is_not_taken_for_prose(self):
        task = {"id": 1, "subject": "r", "status": "in_progress", "anchor": "cd svc; npm test"}
        branch = [todos(task), *edit("e1")]
        lint = [call("todo", "r", action="update", id=1, evidence=[{"command": "npm run lint", "result": "pass"}]), result("todo", "r")]
        self.assertIn("`cd svc; npm test`", self.notice([*branch, *lint]), "S7: another command's evidence does not meet it")
        self.assertIsNone(self.settle([*branch, *bash("b1", "cd svc; npm test")], ledger=False)["result"], "S7b: its run meets it")
        prose = {**task, "anchor": "Design page is open for the boss"}
        self.assertIsNone(self.settle([todos(prose), *edit("e1"), *bash("b1", "Design page is open for the boss")], ledger=False)["result"],
                          "a passing run holding the whole prose anchor meets it")

    def test_a_command_anchor_without_its_tool_installed_is_still_a_command(self):
        task = {"id": 1, "subject": "p", "status": "in_progress", "anchor": "pytest -q tests/x.py"}
        stray = [call("todo", "r", action="update", id=1, evidence=[{"command": "ls", "result": "pass"}]), result("todo", "r")]
        with tempfile.TemporaryDirectory() as empty:
            for branch in ([todos(task), *edit("e1")], [todos(task), *edit("e1"), *stray]):
                with self.subTest(rows=len(branch)):
                    self.assertIn("`pytest -q tests/x.py` after the last change under #1", self.line(self.settle(branch, path=empty)["result"]))

    def test_a_folded_todo_change_reopens_an_already_noticed_session(self):
        task = {"id": 1, "subject": "fix", "status": "in_progress", "anchor": "make check"}
        branch, line = self.deliver([say("Anchor: `make check`"), todos({**task, "status": "pending"}), *edit("e1", "src/a.py")])
        self.assertIn("`make check` after the last change.", line)
        branch = [*branch, todos(task), *edit("e2", "src/b.py")]
        self.assertIn("`make check` after the last change.", self.notice([*branch, todos({**task, "status": "deleted"})]), "F1: the deleted #1's unnoticed change is judged")
        noticed, line = self.deliver(branch)
        self.assertIn("under #1", line)
        self.assertIsNone(self.notice([*noticed, todos({**task, "status": "deleted"})]), "a change already named under #1 stays quiet after the fold")

    def test_a_handoff_line_names_the_other_due_scopes(self):
        a = {"id": 1, "subject": "a", "status": "in_progress", "anchor": "make check"}
        b = {"id": 2, "subject": "b", "status": "in_progress", "anchor": "npm test"}
        branch = [todos(a, {**b, "status": "pending"}), *edit("e1"), todos({**a, "status": "pending"}, b), *edit("e2", "src/b.py"), *bash("b1", "make check")]
        branch, line = self.deliver(branch)
        self.assertIn("todo update on #1", line)
        self.assertIn("Also: #2.", line)
        self.assertIsNone(self.deliver([*branch, *bash("b2", "git status")])[1], "the deferred scope was named, so it stays quiet")

    def test_review_repros_s1_to_s6(self):
        """The reviewer's repro cases (scripts s1 to s6) as fixed tests, with the line each gets now."""
        n = iter(range(1000))

        def act(name: str, **args) -> list[dict]:
            k = f"x{next(n)}"
            return [call(name, k, **args), result(name, k)]
        upd = lambda task, *rows: act("todo", action="update", id=task, evidence=list(rows))
        named = lambda *scopes: {"type": "custom_message", "id": f"n{next(n)}", "customType": "anchorloop-close-guard", "content": "x", "details": {"change": "x", "scopes": list(scopes)}}
        herdr = {"herdr": {"name": "w1"}}
        child = {"id": 5, "subject": "fix", "status": "in_progress", "anchor": "npm test", "metadata": herdr}
        bound = {**child, "owner": "w1"}
        mine = {"id": 1, "subject": "mine", "status": "pending", "anchor": "make check"}
        own = {"id": 1, "subject": "fix", "status": "in_progress", "anchor": "make check", "evidence": [{"command": "scout read", "result": "pass", "ref": "child:scout"}]}
        t1 = {"id": 1, "subject": "fix", "status": "in_progress", "anchor": "make check"}
        stated = say("Anchor: `make check`")
        first = [stated, todos({**t1, "status": "pending"}), *edit("a1", "src/a.py")]
        spec = {"sb": {"spec": {"check": {"run": "make check"}}}}
        owner, other = {"id": 1, "subject": "ship", "status": "completed", "metadata": spec}, {"id": 2, "subject": "o", "status": "in_progress", "metadata": {"waitsOn": "boss"}}
        cases = {
            "S1": ([*act("todo", action="create", subject="mine", anchor="make check"), todos(child, mine), *edit("e"), *upd(5, {"command": "npm test", "result": "pass", "ref": "child:w1"})], "`npm test` after the last change under #5"),
            "S1 bound": ([todos(bound, mine), *edit("e"), *upd(5, {"command": "npm test", "result": "pass", "ref": "child:w1"})], "Anchor:"),
            "S1 own row on the child's todo": ([todos(bound, mine), *edit("e"), *upd(5, {"command": "npm test", "result": "pass"})], "Anchor:"),
            "S1 row on own pending todo": ([todos(bound, mine), *edit("e"), *upd(1, {"command": "ls", "result": "pass"})], None),
            "S2": ([todos(own), *edit("e"), *upd(1, {"command": "scout read 2", "result": "pass", "ref": "child:scout"})], "`make check` after the last change under #1"),
            "S3": ([todos(t1), *edit("e"), todos({**t1, "status": "deleted"})], "Anchor:"),
            "S3c": ([stated, todos(t1), *edit("e"), todos()], "`make check` after the last change."),
            "S4": ([stated, todos({**bound, "metadata": {**herdr, "waitsOn": "w1"}}), *edit("e")], None),
            "S5": ([todos({**t1, "id": 5, "metadata": herdr}), *edit("e"), *upd(5, {"command": "child report read", "result": "pass", "ref": "child:w1"})], "`make check` after the last change under #5"),
            "S6": ([todos({**t1, "anchor": "Rscript tests/run.R"}), *edit("e"), *upd(1, {"command": "ls", "result": "pass"})], "`Rscript tests/run.R`"),
            "S7": ([todos({**t1, "anchor": "cd svc; npm test"}), *edit("e"), *upd(1, {"command": "npm run lint", "result": "pass"})], "`cd svc; npm test`"),
            "S9": ([stated, todos({**bound, "anchor": "make check"}), *edit("e"), *upd(5, {"command": "make check", "result": "pass", "ref": "child:w1"})], "`make check` after the last change."),
            "deferred": ([*act("todo", action="create", subject="ship", metadata=spec), todos(owner, other), *edit("e"), todos(owner, {**other, "metadata": {}})], "under #2"),
            "F1": ([*first, named("session"), todos(t1), *edit("b1", "src/b.py"), todos({**t1, "status": "deleted"})], "`make check` after the last change."),
            "REV named under #1 then deleted": ([*first, named("session"), todos(t1), *edit("b1", "src/b.py"), named("#1"), todos({**t1, "status": "deleted"})], None),
            "G1": ([stated, todos(t1), *edit("b1", "src/b.py"), named("#1"), todos({**t1, "status": "pending"}), *edit("c1", "src/c.py"), todos({**t1, "status": "deleted"})], "`make check` after the last change."),
            "G2": ([stated, todos(t1), *edit("b1", "src/b.py"), named("#1"), todos({**t1, "status": "completed"}), named("#1"), *edit("c1", "src/c.py"), todos()], "`make check` after the last change."),
            "G2 control": ([stated, todos(t1), *edit("b1", "src/b.py"), named("#1"), todos({**t1, "status": "completed"}), named("#1"), *edit("c1", "src/c.py")], "`make check` after the last change."),
        }
        for name, (branch, expected) in cases.items():
            with self.subTest(case=name):
                line = self.line(self.settle(branch, ledger=False)["result"])
                if expected is None:
                    self.assertIsNone(line)
                else:
                    self.assertIn(expected, line or "")

    def test_property_no_parent_change_3_6_0_names_goes_unnamed(self):
        """5,000 seeded sessions against the 3.6.0 guard; tests/close_guard_property.mjs states the invariant and its accepted divergence."""
        proc = subprocess.run([shutil.which("node"), str(REPO / "tests" / "close_guard_property.mjs"), str(EXTENSION), str(REPO / "tests" / "fixtures" / "close-guard-3.6.0.ts"),
                               str(REPO), "5000", "1"], capture_output=True, text=True, cwd=REPO, env={**os.environ, "PATH": FAKE_BIN})
        self.assertEqual(proc.returncode, 0, proc.stderr)
        summary = json.loads(proc.stdout.strip().splitlines()[-1])
        self.assertEqual(summary["sequences"], 5000)
        self.assertGreater(summary["oldLines"], 1000, "the sessions exercise 3.6.0's notices")
        self.assertEqual(summary["failures"], 0, summary["examples"])

    def test_a_todo_with_a_check_is_judged_by_its_commands(self):
        task = {"id": 1, "uid": "t_a", "subject": "fix", "status": "in_progress", "check": {"setup": ["npm ci"], "commands": ["make check"]}}
        branch = [say("Anchor: `npm test`"), todos(task), *edit("e1")]
        line = self.notice(branch)
        self.assertIn("`make check` after the last change under #1", line, "the check's commands judge the todo, not a stated line")
        self.assertNotIn("npm", line, "setup is run, never asked")
        self.assertIsNone(self.settle([*branch, *bash("b1", "make check")], ledger=False)["result"])
        rendered = {**task, "anchor": "`npm test` · setup: npm ci"}
        self.assertIn("`make check`", self.notice([todos(rendered), *edit("e1"), *bash("b1", "npm test")]), "the check wins over the anchor string")

    def test_a_bound_todo_gets_no_evidence_handoff(self):
        task = {"id": 1, "uid": "t_a", "subject": "fix", "status": "in_progress", "anchor": "`make check`", "check": {"commands": ["make check"]}}
        bound = {"boundBranch": {"repo": "/r/.git", "ref": "feat/x"}}
        self.assertIn("todo update on #1", self.notice([todos(task), *edit("e1"), *bash("b1", "make check")]), "unbound: nothing witnesses the run")
        for t in ({**task, "metadata": bound}, {"id": 1, "subject": "fix", "status": "in_progress", "anchor": "make check", "metadata": bound}):
            with self.subTest(check="check" in t):
                self.assertIn("`make check`", self.notice([todos(t), *edit("e1")]))
                self.assertIsNone(self.notice([todos(t), *edit("e1"), *bash("b1", "make check")]), "bound: the ledger witnessed the run itself")

    BOUND = {"id": 1, "uid": "t_a", "subject": "fix", "status": "in_progress", "anchor": "`make check`",
             "check": {"commands": ["make check"], "verdicts": [{"kind": "review", "text": "fresh reviewer"}]}, "metadata": {"boundBranch": {"repo": "/r/.git", "ref": "feat/x"}}}
    HEAD = "0123456789abcdef0123456789abcdef01234567"
    GIT = f"{FAKE_BIN}:{os.path.dirname(shutil.which('git') or '/usr/bin/git')}"

    def report(self, completable: bool, **missing) -> dict:
        return {"items": {"t_a": {"phase": "shown" if completable else "armed", "bound": True, "head": self.HEAD, "completable": completable,
                                  "missing": {"commands": [], "red": [], "verdicts": [], **missing}, **({} if completable else {"reason": "refused"})}}}

    def checkout(self, dirty: bool) -> Path:
        """A repository on `feat/x` whose `src/app.py` was changed after its first commit, the change left uncommitted when `dirty`."""
        root = Path(tempfile.mkdtemp(prefix="close-guard-repo-"))
        git = lambda *args: subprocess.run(["git", "-C", str(root), "-c", "user.name=t", "-c", "user.email=t@t", *args], check=True, capture_output=True)
        git("init", "-q", "-b", "feat/x")
        (root / "src").mkdir()
        (root / "src" / "app.py").write_text("a\n")
        git("add", "."), git("commit", "-qm", "a")
        (root / "src" / "app.py").write_text("b\n")
        if not dirty:
            git("commit", "-qam", "b")
        return root

    def test_the_ledger_judges_a_bound_check(self):
        branch = [todos(self.BOUND), *edit("e1")]
        out = self.settle(branch, phase=self.report(True), cwd=self.checkout(dirty=False), path=self.GIT)
        self.assertIsNone(out["result"], "committed and completable: a child's witnessed run on the new head counts, though this session ran nothing")
        self.assertEqual(out["asked"], [{"v": 1, "session": "sess-1", "items": ["t_a"], "fresh": True}], "fresh: the guard settles right after commits")
        line = self.line(self.settle([*branch, *bash("b1", "make check")], phase=self.report(False, verdicts=[{"index": 0, "kind": "review", "text": "fresh reviewer"}]))["result"])
        self.assertIn(f'todo update {{ id: 1, verdict: {{ index, who, result, head: "{self.HEAD}" }} }}', line, "commands green, verdict open: name it with the head")
        self.assertIn("verdict 0", line)
        self.assertNotIn("make check", line)
        line = self.line(self.settle([*branch, *bash("b1", "make check")], phase=self.report(False, commands=["make check"], red=["pytest -q t.py"], runner="sb"))["result"])
        for token in ("witnessed runs on the head of `make check`", "a witnessed failing run of new `pytest -q t.py`", "sb's passed outcome on the head"):
            self.assertIn(token, line, "the ledger's view wins over this session's green run")
        self.assertIn("refused", self.line(self.settle(branch, phase=self.report(False))["result"]), "nothing listed: the ledger's reason")

    def test_completable_keeps_quiet_only_once_the_change_after_the_last_run_is_committed(self):
        dirty, clean = self.checkout(dirty=True), self.checkout(dirty=False)
        after = [todos(self.BOUND), *bash("b0", "make check"), *edit("e1")]
        line = self.line(self.settle(after, phase=self.report(True), cwd=dirty, path=self.GIT)["result"])
        self.assertIn("no passing run of `make check` after the last change under #1", line, "head unchanged, so completable; the edit is still unrun")
        self.assertIn("commit", line)
        self.assertIsNone(self.settle(after, phase=self.report(True), cwd=clean, path=self.GIT)["result"], "committed, and the ledger asked fresh still completes it")
        self.assertIsNone(self.settle([todos(self.BOUND), *edit("e1"), *bash("b1", "make check")], phase=self.report(True), cwd=dirty, path=self.GIT)["result"],
                          "no change after the last passing run")
        self.assertIn("`make check`", self.line(self.settle(after, phase=self.report(True), cwd=clean)["result"]), "git unreadable: not known committed")

    def test_a_long_line_keeps_the_head_and_the_also_list_whole(self):
        long = "uv run --with pytest pytest -q tests/test_pi_close_guard_rules.py"
        other = {"id": 3, "uid": "t_c", "subject": "other", "status": "in_progress", "anchor": "make check"}
        report = self.report(False, commands=[long, long + " -x"], verdicts=[{"index": 0, "kind": "review", "text": "fresh reviewer"}])
        line = self.line(self.settle([todos(self.BOUND, other), *edit("e1")], phase=report)["result"])
        self.assertIn(f'head: "{self.HEAD}" }} }}', line)
        self.assertTrue(line.endswith(" Also: #3."), line)

    def test_a_reply_outside_the_contract_is_no_answer(self):
        bad = ({"completable": "yes"}, {"completable": False, "missing": {"verdicts": [None]}}, {"completable": False, "missing": {"commands": "x"}},
               {"completable": True, "missing": 5}, {"completable": False, "head": 7}, None, [1])
        for phase in [*({"items": {"t_a": r}} for r in bad), {"items": [1]}, {"items": "x"}, {"completable": True}]:
            with self.subTest(phase=phase):
                self.assertIn("no passing run of `make check` after the last change under #1", self.line(self.settle([todos(self.BOUND), *edit("e1")], phase=phase)["result"]))

    def test_without_the_ledger_s_answer_a_bound_check_is_read_from_the_branch(self):
        verdicts_only = {**self.BOUND, "anchor": "Review verdict: fresh reviewer", "check": {"verdicts": self.BOUND["check"]["verdicts"]}}
        branch = [todos(verdicts_only), *edit("e1"), *bash("b1", "make check")]
        for phase in (None, "reject", {"items": {}}, {"items": {"t_other": {"completable": True}}}):
            with self.subTest(phase=phase):
                line = self.line(self.settle(branch, phase=phase)["result"])
                self.assertIn("1 verdict of #1's check not recorded as passing", line, "492490d's reading")
                self.assertIn("verdict: { index, who, result, head } }", line, "a bound todo's verdict carries its head")
        unbound = {**verdicts_only, "metadata": {}}
        out = self.settle([todos(unbound), *edit("e1")], phase=self.report(True))
        self.assertEqual(out["asked"], [], "the ledger does not witness an unbound todo, so it is not asked")
        self.assertIn("verdict: { index, who, result } }", self.line(out["result"]))

    def test_a_bound_todo_without_a_uid_gets_its_branch_head_in_the_verdict_line(self):
        repo = self.checkout(dirty=False)
        sha = subprocess.run(["git", "-C", str(repo), "rev-parse", "feat/x"], capture_output=True, text=True, check=True).stdout.strip()
        task = {k: v for k, v in self.BOUND.items() if k != "uid"} | {"check": {"verdicts": self.BOUND["check"]["verdicts"]},
                                                                      "metadata": {"boundBranch": {"repo": str(repo / ".git"), "ref": "feat/x"}}}
        out = self.settle([todos(task), *edit("e1")], phase=self.report(True), cwd=repo, path=self.GIT)
        self.assertEqual(out["asked"], [], "no uid to ask by")
        self.assertIn(f'verdict: {{ index, who, result, head: "{sha}" }} }}', self.line(out["result"]))

    def test_a_ledger_that_never_answers_is_waited_on_six_seconds_at_most(self):
        start = time.monotonic()
        line = self.line(self.settle([todos(self.BOUND), *edit("e1")], phase="hang")["result"])
        self.assertLess(time.monotonic() - start, 9)
        self.assertIn("`make check`", line, "timed out: 492490d's reading")

    def test_a_verdict_only_check_asks_for_its_verdict_never_a_run(self):
        review = {"kind": "review", "text": "fresh reviewer"}
        record = lambda result: {**review, "who": "r", "result": result, "at": "2026-12-10T00:00:00.000Z"}
        task = {"id": 2, "uid": "t_b", "subject": "review", "status": "in_progress", "anchor": "Review verdict: fresh reviewer", "check": {"verdicts": [review]}}
        branch, line = self.deliver([todos(task), *edit("e1")])
        for token in ("#2", "verdict", "todo update"):
            self.assertIn(token, line)
        for token in ("evidence", "run", "`"):
            self.assertNotIn(token, line, "a verdict is recorded, not run")
        self.assertIsNone(self.deliver([*branch, todos({**task, "activeForm": "reviewing"}), *edit("e2")])[1], "named once")
        passed = {**task, "check": {**task["check"], "recorded": [record("pass")]}}
        self.assertIsNone(self.notice([todos(task), *edit("e1"), todos(passed)]))
        self.assertIsNone(self.notice([todos(passed), *edit("e1")]))
        failed = {**task, "check": {**task["check"], "recorded": [record("pass"), record("fail")]}}
        self.assertIn("#2", self.notice([todos(task), *edit("e1"), todos(failed)]), "a later failing record overrides the pass")

    def test_a_runner_check_is_the_runner_s(self):
        sb = {"sb": {"spec": {"check": {"run": "make check"}}}}
        check = {"runner": "sb", "result": "metadata.sb.result"}
        task = {"id": 3, "uid": "t_c", "subject": "ship", "status": "in_progress", "anchor": "Run by sb, outcome in metadata.sb.result", "check": check, "metadata": sb}
        for t in (task, {k: v for k, v in task.items() if k != "anchor"}):
            with self.subTest(anchor="anchor" in t):
                self.assertIsNone(self.notice([todos(t), *edit("e1")]), "the runner runs it, so the agent is asked nothing")
                self.assertIsNone(self.notice([todos(t), *edit("e1"), todos({**t, "status": "completed"})]))
        reviewed = {**task, "check": {**check, "verdicts": [{"kind": "review", "text": "fresh reviewer"}]}}
        line = self.notice([todos(reviewed), *edit("e1")])
        self.assertIn("verdict", line)
        self.assertNotIn("make check", line)

    def test_earlier_proposed_entries_are_kept(self):
        prior = {"type": "custom", "customType": "other", "data": {}}
        out = self.settle([say("Anchor: `pytest -q`"), *edit("e1")], entries=[prior])["result"]
        self.assertEqual(out["entries"][0], prior)
        self.assertEqual(out["entries"][1]["customType"], "anchorloop-close-guard")


if __name__ == "__main__":
    unittest.main()
