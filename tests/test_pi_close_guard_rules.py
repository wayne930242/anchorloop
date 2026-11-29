"""Unit tests for pi/support/close-guard-rules.ts, the close guard's pure rules, called through Node."""

import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

RULES = Path(__file__).resolve().parent.parent / "pi" / "support" / "close-guard-rules.ts"

HARNESS = """
const rules = await import(process.argv[1]);
const calls = JSON.parse(process.argv[2]);
console.log(JSON.stringify(calls.map(([name, ...args]) => rules[name](...args) ?? null)));
"""


@unittest.skipUnless(shutil.which("node"), "node is required to load the pi extension")
class TestCloseGuardRules(unittest.TestCase):
    def call(self, *calls: list) -> list:
        proc = subprocess.run(["node", "--input-type=module", "-e", HARNESS, RULES.as_uri(), json.dumps(calls)], capture_output=True, text=True)
        self.assertEqual(proc.returncode, 0, proc.stderr)
        return json.loads(proc.stdout.strip().splitlines()[-1])

    def test_commands_of_an_anchor(self):
        self.assertEqual(self.call(["commandsOf", "`npm  test` and `npm run lint`", False], ["commandsOf", "make  check", True], ["commandsOf", "make check", False]),
                         [["npm test", "npm run lint"], ["make check"], []])

    def test_the_anchor_line_of_a_text(self):
        self.assertEqual(self.call(["anchorLine", "Plan.\n**Anchor:** `pytest -q`"], ["anchorLine", "Verify: by eye"], ["anchorLine", "Anchor: the reviewer's verdict"]),
                         ["`pytest -q`", None, "the reviewer's verdict"])

    def test_a_todo_anchor_reads_as_prose(self):
        prose = ("Design page is open for the boss", "FE2 car checks on final SHA", "python3 tests/x.py passes; settings show 0.7.2", "tests pass, lint clean",
                 "頁面已開給老闆", "line one\nline two")
        commands = ("make check", "go test ./...", "PYTHONPATH=. pytest -q", "uv run --with pytest pytest -q -k Foo", "`make check` passes on the final SHA")
        self.assertEqual(self.call(*[["readsAsProse", t] for t in (*prose, *commands)]), [True] * len(prose) + [False] * len(commands))

    def test_a_todo_s_own_anchor(self):
        got = self.call(["todoAnchor", {"id": 1, "status": "in_progress", "anchor": "make check"}],
                        ["todoAnchor", {"id": 1, "status": "in_progress", "anchor": " ", "metadata": {"anchor": "Design page is open"}}],
                        ["todoAnchor", {"id": 1, "status": "in_progress", "metadata": {"sb": {"spec": {"check": {"run": "npm test"}}}}}],
                        ["todoAnchor", {"id": 1, "status": "in_progress"}])
        self.assertEqual(got, [{"commands": ["make check"], "prose": False, "ledger": True}, {"commands": [], "prose": True, "ledger": True},
                               {"commands": ["npm test"], "prose": False, "ledger": False}, None])

    def test_a_change_belongs_to_the_todos_in_progress_that_are_not_a_child_s(self):
        plain = {"id": 1, "status": "in_progress"}
        anchored = {"id": 2, "status": "in_progress", "anchor": "make check"}
        bound = {"id": 3, "status": "in_progress", "anchor": "npm test", "metadata": {"herdr": {"name": "w1"}}}
        reported = {"id": 4, "status": "in_progress", "anchor": "npm test", "evidence": [{"command": "npm test", "result": "pass", "ref": "child:w2"}]}
        owned = {"id": 5, "status": "in_progress", "anchor": "npm test", "owner": "helper", "evidence": [{"command": "npm test", "result": "pass", "ref": "run:7"}]}
        got = self.call(["changeScopes", [plain, anchored]], ["changeScopes", [plain]], ["changeScopes", [bound, reported]], ["changeScopes", [bound, owned]],
                        ["changeScopes", [{**anchored, "status": "pending"}]], ["changeScopes", []])
        self.assertEqual(got, [[2], [1], [None], [5], [None], [None]])

    def test_the_anchor_and_evidence_of_a_todo_call(self):
        got = self.call(["callAnchor", {"tasks": [{"anchor": "old"}, {"metadata": {"anchor": "make check"}}, {"anchor": " "}]}],
                        ["callAnchor", {"metadata": {"sb": {"spec": {"check": {"run": 3}}}}}],
                        ["evidenceRows", {"id": 7, "evidence": [{"command": "make  check", "result": "pass"}, {"command": "ls", "result": "skip"}, {"command": "make check", "result": "fail"}]}, 4])
        self.assertEqual(got, ["make check", None, [{"seq": 4, "command": "make check", "ok": True, "task": 7}, {"seq": 4, "command": "make check", "ok": False, "task": 7}]])

    def test_waits(self):
        base = {"id": 1, "status": "in_progress"}
        got = self.call(["waits", {**base, "metadata": {"waitsOn": "CI"}}], ["waits", {**base, "metadata": {"waitsOn": " "}}], ["waits", {**base, "metadata": {"until": "2099-12-01T09:00Z"}}],
                        ["waits", {**base, "metadata": {"until": "2099-02-30"}}], ["waits", {**base, "status": "completed", "metadata": {"waitsOn": "CI"}}])
        self.assertEqual(got, [True, False, True, False, False])

    def test_reports_are_prose_outside_the_repository_or_under_scratch_tmp_or_reviews(self):
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp).resolve() / "proj"
            (repo / ".git").mkdir(parents=True)
            (repo / "src" / "deep").mkdir(parents=True)
            root, cwd = str(repo), str(repo / "src" / "deep")
            reports = ("~/Downloads/x.md", "/tmp/plan.md", "/private/tmp/plan.txt", str(Path(tmp).resolve() / "elsewhere.md"), f"{root}/scratch/r.md",
                       f"{root}/a/box-reviews/r.md", f"{root}/tmp/n.rst", "../../reviews/r.txt")
            changes = (f"{root}/README.md", f"{root}/AGENTS.md", "notes.md", f"{root}/docs/reviews.md", "/tmp/fix.py", f"{root}/src/app.py")
            got = self.call(["repoRoot", cwd], ["repoRoot", tmp], *[["isReport", p, cwd, root] for p in (*reports, *changes)])
            self.assertEqual(got[0], root)
            self.assertEqual(got[1], tmp, "no .git up the tree: the working directory itself")
            self.assertEqual(got[2:], [True] * len(reports) + [False] * len(changes))

    def test_judge_takes_the_latest_run_or_row_of_each_command(self):
        run = lambda seq, command, ok=True: {"seq": seq, "command": command, "ok": ok}
        got = self.call(["judge", ["make check", "npm test"], [run(1, "make check"), run(5, "cd svc && npm test")], [], 3],
                        ["judge", ["make check"], [run(4, "make check")], [{**run(6, "make check", False), "task": 1}], 3],
                        ["judge", ["make check"], [run(4, "echo make check")], [], 3])
        self.assertEqual(got, [{"missing": ["make check"], "runIds": [1, 5], "passed": 5}, {"missing": ["make check"], "runIds": [4], "passed": 4},
                               {"missing": [], "runIds": [], "passed": 4}])


if __name__ == "__main__":
    unittest.main()
