"""Unit tests for pi/support/close-guard-rules.ts, the close guard's pure rules, called through Node."""

import json
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

RULES = Path(__file__).resolve().parent.parent / "pi" / "support" / "close-guard-rules.ts"

# The commands the anchors in these tests start with, as fake executables, and `Design` as a file that does not run.
FAKE_BIN = tempfile.mkdtemp(prefix="close-guard-rules-bin-")
for name in ("make", "npm", "go", "pytest", "uv", "grep", "Rscript", "R"):
    Path(FAKE_BIN, name).write_text("#!/bin/sh\n")
    Path(FAKE_BIN, name).chmod(0o755)
Path(FAKE_BIN, "Design").write_text("not executable\n")

HARNESS = """
const rules = await import(process.argv[1]);
const calls = JSON.parse(process.argv[2]);
console.log(JSON.stringify(calls.map(([name, ...args]) => rules[name](...args) ?? null)));
"""


@unittest.skipUnless(shutil.which("node"), "node is required to load the pi extension")
class TestCloseGuardRules(unittest.TestCase):
    def call(self, *calls: list) -> list:
        proc = subprocess.run([shutil.which("node"), "--input-type=module", "-e", HARNESS, RULES.as_uri(), json.dumps(calls)], capture_output=True, text=True,
                              env={**os.environ, "PATH": FAKE_BIN})
        self.assertEqual(proc.returncode, 0, proc.stderr)
        return json.loads(proc.stdout.strip().splitlines()[-1])

    def test_commands_of_an_anchor(self):
        self.assertEqual(self.call(["commandsOf", "`npm  test` and `npm run lint`", False], ["commandsOf", "make  check", True], ["commandsOf", "make check", False]),
                         [["npm test", "npm run lint"], ["make check"], []])

    def test_the_anchor_line_of_a_text(self):
        self.assertEqual(self.call(["anchorLine", "Plan.\n**Anchor:** `pytest -q`"], ["anchorLine", "Verify: by eye"], ["anchorLine", "Anchor: the reviewer's verdict"]),
                         ["`pytest -q`", None, "the reviewer's verdict"])

    def test_a_todo_anchor_is_a_command_when_its_first_word_runs(self):
        prose = ("Design page is open for the boss", "FE2 car checks on final SHA", "tests pass, lint clean", "頁面已開給老闆", "Boss approved the PR text")
        commands = ("make check", "go test ./...", "PYTHONPATH=. pytest -q", "uv run --with pytest pytest -q -k Foo", "`make check` passes on the final SHA",
                    "cd svc; npm test", "Rscript tests/run.R", "R CMD check .", "pytest -k 'a, b'", "grep -q 版本 README.md", "Invoke-Pester",
                    "./scripts/check.sh", "~/bin/check", "scripts/check.sh --fast")
        got = self.call(*[["readsAsProse", t] for t in (*prose, *commands)])
        self.assertEqual(dict(zip((*prose, *commands), got)), {**{t: True for t in prose}, **{t: False for t in commands}})

    def test_a_command_stays_a_command_on_a_machine_without_its_tool(self):
        with tempfile.TemporaryDirectory() as empty:
            prose = ("Design page is open for the boss", "FE2 car checks on final SHA", "tests pass, lint clean", "頁面已開給老闆", "Boss approved the PR text")
            commands = ("pytest -q tests/x.py", "Rscript tests/run.R", "Rscript run.R", "R CMD check .", "go test ./...", "make check", "pytest -k 'a, b'",
                        "cd svc; npm test", "boss approved the PR text", "4a5af255", "python3 tests/x.py passes; settings show 0.7.2")
            got = self.call(*[["readsAsProse", t, empty] for t in (*prose, *commands)])
            self.assertEqual(dict(zip((*prose, *commands), got)), {**{t: True for t in prose}, **{t: False for t in commands}},
                             "prose needs a first word that does not run and a prose sign: a capitalized first word before a plain word, CJK, or `, `")

    def test_the_tool_path_adds_the_repository_s_own_bins(self):
        with tempfile.TemporaryDirectory() as tmp:
            Path(tmp, ".venv", "bin").mkdir(parents=True)
            Path(tmp, ".venv", "bin", "vitest").write_text("#!/bin/sh\n")
            Path(tmp, ".venv", "bin", "vitest").chmod(0o755)
            path = self.call(["toolPath", tmp])[0]
            self.assertEqual(path.split(":"), [FAKE_BIN, f"{tmp}/.venv/bin", f"{tmp}/node_modules/.bin"])
            self.assertEqual(self.call(["readsAsProse", "vitest run, then lint", path], ["readsAsProse", "vitest run, then lint"]), [False, True])

    def test_a_todo_s_own_anchor(self):
        got = self.call(["todoAnchor", {"id": 1, "status": "in_progress", "anchor": "make check"}],
                        ["todoAnchor", {"id": 1, "status": "in_progress", "anchor": " ", "metadata": {"anchor": "Design page is open"}}],
                        ["todoAnchor", {"id": 1, "status": "in_progress", "metadata": {"sb": {"spec": {"check": {"run": "npm test"}}}}}],
                        ["todoAnchor", {"id": 1, "status": "in_progress"}])
        self.assertEqual(got, [{"text": "make check", "commands": ["make check"], "prose": False, "ledger": True},
                               {"text": "Design page is open", "commands": [], "prose": True, "ledger": True},
                               {"text": "npm test", "commands": ["npm test"], "prose": False, "ledger": False}, None])

    def test_a_todo_with_a_check_is_read_from_the_check(self):
        review = {"kind": "review", "text": "fresh reviewer"}
        record = lambda result: {**review, "who": "r", "result": result, "at": "2026-12-10T00:00:00.000Z"}
        sb = {"sb": {"spec": {"check": {"run": "npm test"}}}}
        got = self.call(
            ["todoAnchor", {"id": 1, "status": "in_progress", "anchor": "`npm test` · setup: npm ci", "check": {"setup": ["npm ci"], "commands": ["make  check"]}}],
            ["todoAnchor", {"id": 1, "status": "in_progress", "anchor": "Review verdict: fresh reviewer", "check": {"verdicts": [review]}}],
            ["todoAnchor", {"id": 1, "status": "in_progress", "check": {"verdicts": [review], "recorded": [record("fail"), record("pass")]}}],
            ["todoAnchor", {"id": 1, "status": "in_progress", "check": {"verdicts": [review], "recorded": [record("pass"), record("fail")]}}],
            ["todoAnchor", {"id": 1, "status": "in_progress", "anchor": "Run by sb, outcome in metadata.sb.result", "metadata": sb,
                            "check": {"runner": "sb", "result": "metadata.sb.result"}}],
            ["todoAnchor", {"id": 1, "status": "in_progress", "check": {"commands": ["make check"], "verdicts": [review]}}])
        self.assertEqual(got, [{"text": "`npm test` · setup: npm ci", "commands": ["make check"], "prose": False, "ledger": True},
                               {"text": "Review verdict: fresh reviewer", "commands": [], "prose": False, "ledger": True, "verdicts": 1},
                               {"text": "verdicts", "commands": [], "prose": False, "ledger": True, "verdicts": 0},
                               {"text": "verdicts", "commands": [], "prose": False, "ledger": True, "verdicts": 1},
                               {"text": "Run by sb, outcome in metadata.sb.result", "commands": [], "prose": False, "ledger": True, "verdicts": 0},
                               {"text": "`make check`", "commands": ["make check"], "prose": False, "ledger": True}],
                         "commands come from check.commands, never setup or the anchor string; a check without commands is judged by its verdicts")

    def test_a_change_belongs_to_the_todos_in_progress_that_are_not_a_child_s(self):
        plain = {"id": 1, "status": "in_progress"}
        anchored = {"id": 2, "status": "in_progress", "anchor": "make check"}
        bound = {"id": 3, "status": "in_progress", "anchor": "npm test", "owner": "w1", "metadata": {"herdr": {"name": "w1"}}}
        taken = {**bound, "id": 6, "owner": "main"}
        reported = {"id": 4, "status": "in_progress", "anchor": "npm test", "evidence": [{"command": "npm test", "result": "pass", "ref": "child:w2"}]}
        owned = {"id": 5, "status": "in_progress", "anchor": "npm test", "owner": "helper", "evidence": [{"command": "npm test", "result": "pass", "ref": "run:7"}]}
        got = self.call(["changeScopes", [plain, anchored]], ["changeScopes", [plain]], ["changeScopes", [bound]], ["changeScopes", [bound, reported]],
                        ["changeScopes", [bound, owned]], ["changeScopes", [taken]], ["changeScopes", [{**anchored, "status": "pending"}]], ["changeScopes", []])
        self.assertEqual(got, [[2], [1], [None], [4], [5], [6], [None], [None]], "only a todo still owned by its bound child is the child's")

    def test_the_anchor_and_evidence_of_a_todo_call(self):
        got = self.call(["callAnchor", {"tasks": [{"anchor": "old"}, {"metadata": {"anchor": "make check"}}, {"anchor": " "}]}],
                        ["callAnchor", {"metadata": {"sb": {"spec": {"check": {"run": 3}}}}}],
                        ["evidenceRows", {"id": 7, "evidence": [{"command": "make  check", "result": "pass"}, {"command": "ls", "result": "skip"}, {"command": "make check", "result": "fail", "ref": "child:w1"}]}, 4])
        self.assertEqual(got, ["make check", None, [{"seq": 4, "command": "make check", "ok": True, "task": 7, "child": False},
                                                    {"seq": 4, "command": "make check", "ok": False, "task": 7, "child": True}]])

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
            reports = ("~/Downloads/x.md", "/tmp/plan.md", str(Path(tmp).resolve() / "elsewhere.md"), f"{root}/scratch/r.md",
                       f"{root}/a/box-reviews/r.md", f"{root}/tmp/n.rst", "../../reviews/r.txt")
            changes = (f"{root}/README.md", f"{root}/AGENTS.md", "notes.md", f"{root}/docs/reviews.md", "/tmp/fix.py", f"{root}/src/app.py")
            got = self.call(["repoRoot", cwd], ["repoRoot", tmp], *[["isReport", p, cwd, root] for p in (*reports, *changes)])
            self.assertEqual(got[0], root)
            self.assertEqual(got[1], tmp, "no .git up the tree: the working directory itself")
            self.assertEqual(got[2:], [True] * len(reports) + [False] * len(changes))

    def test_a_repository_under_tmp_keeps_its_prose(self):
        with tempfile.TemporaryDirectory(dir="/tmp") as tmp:
            repo = Path(tmp) / "proj"
            (repo / ".git").mkdir(parents=True)
            got = self.call(*[["isReport", p, str(repo), str(repo)] for p in ("README.md", "docs/a.md", "scratch/r.md", "/tmp/elsewhere.md")])
            self.assertEqual(got, [False, False, True, True])

    def test_judge_takes_the_latest_run_or_row_of_each_command(self):
        run = lambda seq, command, ok=True: {"seq": seq, "command": command, "ok": ok}
        got = self.call(["judge", ["make check", "npm test"], [run(1, "make check"), run(5, "cd svc && npm test")], [], 3],
                        ["judge", ["make check"], [run(4, "make check")], [{**run(6, "make check", False), "task": 1}], 3],
                        ["judge", ["make check"], [run(4, "echo make check")], [], 3])
        self.assertEqual(got, [{"missing": ["make check"], "runIds": [1, 5]}, {"missing": ["make check"], "runIds": [4]}, {"missing": [], "runIds": []}])


if __name__ == "__main__":
    unittest.main()
