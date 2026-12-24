# How anchorloop's extensions work

The full behavior behind the [README](../README.md). The skills tell an agent how to work; the two pi extensions below catch what is cheap to catch in code, and neither starts a turn. `pi/validate-tool-use.ts` alone registers a tool, `scoped_check`, with its `/scoped-check` command.

| Extension | What it does | Section |
| --- | --- | --- |
| `pi/close-guard.ts` | Adds one line when a run settles after this session changed a file with no passing run of its anchor since. | [The close guard](#the-close-guard) |
| `pi/validate-tool-use.ts` | Validates skills, instruction files, and specs after each edit, and runs your scoped checks on the added lines. | [Validators](#validators) |

## The close guard

The one claim worth checking in code is the last one a run makes: that the check it named passed on the tree it leaves behind.
When a run settles, `pi/close-guard.ts` reads the session branch and, if a file this session changed has no passing run of its anchor since, adds one short line to the session.
The line is shown in the transcript and reaches the model with the next prompt; it never starts a turn.

<details>
<summary>What counts as the anchor, a change, and a passing run</summary>

The session's anchor is the last labelled check line (`Anchor:`, `Reality anchor:`, `Gate:`, `Gates:`, `Check:`, `Checks:`, `Verify:`, `Verification:`, `Done when:`, `檢查：`, `驗證：`, `驗收：`; bold, list, and heading markers also count; a label other than `Anchor:` counts only when its line holds a backticked command) in the brief, meaning the first user message, or in the agent's text. In a branch without pi-todo-ledger's `todo/v1` snapshots, the last anchor on a `todo` call takes its place when it came later: the guard reads the call first, then each `tasks[]` item in order, taking the first non-empty string from `anchor` and `metadata.anchor` at each step, or else the `metadata.sb.spec.check.run` of a straw-boss check spec.
With the ledger, a todo's own check is read from the latest snapshot: with a `check`, that alone, its `commands` (never `setup`), else, for a verdict-only or a runner's check, its `verdicts` recorded as passing, so neither asks for a run; without one, its `anchor`, else its `metadata.anchor`, else its check spec's `run`. A todo with none of these is judged by the session's anchor.
Each backticked command in an anchor is one check; a todo anchor without backticks is one command as written, and reads as prose only when its first word does not run and it shows a sign of prose: a capitalized first word before a plain lowercase word, CJK text, or a `, ` outside quotes. A word runs when it is a path (`./x`, `~/x`, `dir/x`), an `ENV=` assignment, a PowerShell `Verb-Noun` cmdlet, a shell builtin such as `cd`, or an executable on `PATH` or in the repository's `.venv/bin` or `node_modules/.bin`.
A stated anchor with no command, such as a reviewer's verdict or a person's acceptance, is not judged unless it is a todo's `check.verdicts`; a todo anchor that reads as prose is met by passing evidence recorded on that todo, or by a passing run whose command holds its whole text.
A todo bound to a branch (`metadata.boundBranch.ref`) with a `check` is judged by the ledger, not by the branch: the guard asks pi-todo-ledger 0.17.0 or later through the `todo:phase` event, with `fresh: true` so a commit made just before counts, whether `todo update { status: "completed" }` would be accepted now, on the runs the ledger witnessed on the bound head, those of a child launched on the todo included. A todo it would complete gets no line once every file its changes touched is committed; while one is not (by `git status --porcelain`, or when git cannot say), the head the ledger judged lacks that change, so the guard judges the todo from the branch as above, and a line for a missing run ends with `commit the change and run it on the new head`. Otherwise the line names what its check lacks: verdicts to record with the head, the runner's outcome, commands with no witnessed passing run on the head, or `new` commands with no witnessed failing run, else the ledger's reason; command lists are shortened first, so the head and the `Also:` list stay whole. With no answer within six seconds, a rejected one, a reply outside the contract, or a todo the answer leaves out, the guard judges that todo from the branch as above; a todo with no `uid` is never asked.

A change is a `write` or `edit` that succeeded, other than a report or plan: a prose file (`.md`, `.markdown`, `.txt`, `.rst`) outside the session's repository (the nearest directory up from the working directory holding `.git`, else the working directory), such as one in `/tmp`, or under a `scratch/`, `tmp/`, or `*reviews/` directory of the repository. Any other prose, such as a root `README.md` or `AGENTS.md`, is a change, but prose written after a code change does not move the last change, so a changelog written after the check does not undo it.
Each change belongs to the todos in progress when it was made, only the anchored ones when some are, and with no todo in progress to the session. A todo whose work runs in a child takes no change: the ledger bound a child's run to it (`metadata.herdr`) and its `owner` is still that child; a change the parent makes beside it belongs to the session, and the child's own edits are in the child's session. Once the owner changes, the parent works the todo again.
A run of a check is a `bash` call, or a monitor started with `MonitorCreate` once its outcome arrives, whose command contains the check's text, with runs of spaces collapsed, so `uv run pytest -q tests/` counts for `pytest -q`.
A run passes when its exit code is 0; each `evidence` row a `todo` call records counts as a run of each check its `command` contains, passing or failing by its `result`, and the latest run or row of a check wins. A todo counts the rows recorded on it, the session every row; a row with a `ref` of `child:<id>`, or one recorded on a child's todo, covers no change of the parent.

The guard speaks when a todo or the session holds a change and either it has no anchor and no passing evidence since, or some check's latest run came before its last change or failed, or its prose anchor has no passing evidence since. Changes outside any todo count only once the session started the loop: it read the `SKILL.md` of an anchorloop skill, stated an anchor, or holds a todo with one; a session that never did, such as one prose edit, gets no line for them.
The line names the checks still missing and their todo, for example:

```text
anchorloop: no passing run of `pytest -q` after the last change under #3.
```

A prose anchor gets `anchorloop: the anchor of #3 names no command; once it is met, record evidence for #3 with todo update.` instead; a check judged by its verdicts gets `anchorloop: 1 verdict of #3's check not recorded as passing; once met, record each with todo update { id: 3, verdict: { index, who, result } }.`, with `head` after `result` on a bound todo, filled in with the bound branch's head when git can read it; when several are due, the line names the latest and lists the rest after `Also:`, as the evidence reminder below does for those due beside it.
After a line, every change of each scope it named counts as named, and so does each later change of that scope until a passing run or row of its check; a scope is due while it holds a change not named. For a todo judged by a command anchor (its own or the session's), a change to that todo's entry in the list makes its changes unnamed again; a change to another todo does not. That is a deliberate divergence from 3.6.0, which repeats the line on any change to the todo list: one line per stretch of changes ends that loop, as 3.6.0 itself gives one line per session without the ledger. Without `todo/v1` snapshots, one line holds for the rest of the session, as in 3.6.0.
A todo completed with its check still missing is named once more at its closing and never after; a todo deleted or cleared from the list is no longer named, and its changes are judged as the session's, each keeping whether a line already named it; a prose anchor gets one line per stretch of changes.
It also stays quiet while the change's todo waits, that is, while it is open and has `metadata.waitsOn` set or a `metadata.until` still ahead (pi-todo-ledger's `waitsOn` and `until` fields; `until` counts only as an ISO date or date-time with a `T` on a real calendar day, the form the ledger and straw-boss accept); for the session's changes, while every todo in progress waits, unless a todo was completed after the last change.
A todo closed by the ledger's hand-over event (pi-todo-ledger 0.23.0 or later, `handedOver`), because a merge train took its car, gets no line and no evidence reminder: the train holds its check now. The guard trusts the field only on a todo that was open in this session just before, and never while a `todo` import runs, since an import can bring the field in. Its changes stay the train's when the todo is deleted or cleared. A returned car reopens the todo, and its changes are judged again.
A plan kept in the `coordinating` skill's default plan record writes the fields the guard reads: each task's `anchor`, and a wait in `metadata.waitsOn` or `metadata.until`; a task the plan gives a child counts as the child's only once the ledger binds the child's run to it (`metadata.herdr`).

With pi-todo-ledger installed, the guard also names an unbound todo whose own `anchor` passed and asks the agent to append any unrecorded runs with `todo update`: one `evidence` item per run, with `command`, `result: "pass"`, and `sha` when known. A todo bound to a branch gets no such line, since the ledger witnesses its runs itself.
The guard identifies the todo by applying the branch’s `todo/delta-v1` changes to its latest `todo/v1` snapshot; it judges the run from the bash result, never from the ledger.
For this reminder, each check must pass as written after the last edit (a simple `cd dir &&` or `uv run` prefix also counts); a command that only prints the check or masks its failure supplies no evidence.
The same run gets one reminder, visible on the next prompt; only the agent can write the ledger.
Everything is read from the branch, so a resumed or reloaded session reads the same state.

</details>

## Validators

Skill and instruction files drift in small ways that are cheap to catch the moment they are written.
The same handler runs a project's [scoped checks](https://wayne930242.github.io/anchorloop/guide/scoped-checks/), which comment on the lines an edit adds.

<details>
<summary>What is validated, and where the rules live</summary>

After each `write` or `edit`, `pi/validate-tool-use.ts` validates the file in-process (`pi/support/validators.ts`, a port of `hooks/validators/`).
It appends suggestions for `SKILL.md` (at most three red-line advisories per edit), instruction files (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `rules/`), and `docs/specs/` artifacts.
It needs no Python.
The Python validators in `hooks/` remain for `validate_all.py` and the parity test.

</details>
