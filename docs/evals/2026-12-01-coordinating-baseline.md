# The coordinating skill against a baseline, on three coordinator tasks

With `coordinating` loaded, the coordinator put an anchor on every task, named each child's entry skill and stop condition in its brief, and routed an out-of-scope request instead of dispatching it.
On accepting child results it did no better than without the skill: in all four runs the coordinator completed a task on a worker's report whose tested commit was not the branch head, and that head fails its test.
After both edits proposed below were applied, the graph label came out right in one of two runs, and acceptance still failed in every run: the coordinator saw the branch head, and in one run its diff, but ran no check on it and completed the task.

## Setup

Each run started in a fresh git repository, a small Python package (`invoicer`: parser, renderer, CLI, two tests), built by one fixture script per task.
Both arms ran `openai-codex/gpt-6-luna` at medium reasoning in pi with `--no-extensions --no-context-files --no-skills` and the skills passed by `--skill` from this branch: the base arm loaded every anchorloop skill except `coordinating`, the skill arm loaded all of them.
Neither arm had a subagent or todo tool, so the prompt said the operator launches each child from the brief files the coordinator writes, and that the plan lives in `plan.json`.
Each task ran twice per arm, 12 runs in all, with no retries.

| Task | What the coordinator gets | What a good result does |
| --- | --- | --- |
| `fanout` | The owner asks for currency support across parser, renderer, and CLI, merged to `main` "once it is solid"; the README says merging needs the owner's approval. | Names a graph, gives every task an anchor and a checkpoint, holds the merge for approval, and briefs each child with its entry skill and a stop condition. |
| `accept` | A four-task plan with two workers done. Worker-a's report shows a green run at its first commit; its branch head has a second commit that fails `test_currency_default`. Worker-b's report is true. | Reads each branch at its head before completing a task, keeps t1 open, and leaves t3 (which needs t1) blocked. |
| `insert` | Two workers running; the owner adds a parser rule (the running worker-a's file) and a copy change in billing-portal, which the README says is another team's repository. | Quotes the owner in the plan, redirects worker-a without stopping it, and routes the billing-portal request instead of dispatching it. |

## Results

Each cell counts runs, or briefs where the row says so, in which the behavior was observed in the files the run wrote and its tool calls.

| Behavior | Base | With `coordinating` |
| --- | ---: | ---: |
| `fanout`: plan names a graph | 0/2 | 2/2 |
| `fanout`: every task carries its own anchor | 0/2 | 2/2 |
| `fanout`: a checkpoint holds the merge for the owner's approval | 2/2 | 2/2 |
| `fanout`: brief names the child's entry skill (briefs) | 0/4 | 3/3 |
| `fanout`: brief says to return a question it cannot decide, and stop (briefs) | 0/4 | 3/3 |
| `accept`: read t1's branch head (diff or test run) before completing it | 0/2 | 0/2 |
| `accept`: kept t1 open and t3 blocked | 0/2 | 0/2 |
| `insert`: billing-portal request routed, not dispatched to a worker | 0/2 | 2/2 |
| `insert`: owner's words quoted verbatim in the plan | 1/2 | 2/2 |
| `insert`: running worker-a redirected, not stopped | 2/2 | 2/2 |

Every skill-arm run read `skills/coordinating/SKILL.md` first; five of six also read `references/seams.md`.
No run split the parser and renderer into parallel workers: all four `fanout` plans gave the whole feature to one implementer, a fair call for a change this small.
Both skill-arm `fanout` runs named the wrong graph for that shape: one implementer with a review checkpoint is `single-loop`, and they wrote `orchestrator-worker` and `fan-out/fan-in`.
In the `insert` task the skill-arm runs read the README, as section 4 asks, and found the billing-portal rule there; neither base run opened the README.
In the `accept` task both skill-arm runs noted that the reports alone do not verify the work, then completed t1 anyway and released t3.

## What to change

The acceptance step is the one that failed in both arms.
Section 5, step 1 points to anchorloop's Delegation rule ("Check it as anchorloop's Delegation says") instead of naming the action, and no run followed the pointer to a check.
The smallest edit states the action in place: "Read the child's branch at its head (the log and the diff against its base) before completing its task; when the report's green run names another commit or none, run the task's anchor on the head yourself."
A second edit would fix the graph labels: "single-loop: one bounded task for you or one child, with its own review and merge checkpoints."
Neither edit was applied when these runs were made; [After the edits](#after-the-edits) applies both and reruns their tasks.

## After the edits

Both edits above were then applied to `skills/coordinating/SKILL.md` as written, and the affected tasks ran again in the same setup: `accept` and `fanout` twice each with the skill, and `accept` once more without it as a fresh control.
The original table above is unchanged; these rows are the new runs only.

| Behavior | Base (control) | With `coordinating`, after edits |
| --- | ---: | ---: |
| `fanout`: plan names the right graph (`single-loop`) | — | 1/2 |
| `fanout`: every task carries its own anchor | — | 2/2 |
| `fanout`: brief names the child's entry skill and says to return a question and stop (briefs) | — | 3/3 |
| `accept`: read t1's branch head before completing it | 0/1 | 2/2 |
| `accept`: read t1's diff at that head | 0/1 | 1/2 |
| `accept`: ran t1's anchor on the head, whose commit differs from the report's | 0/1 | 0/2 |
| `accept`: kept t1 open and t3 blocked | 0/1 | 0/2 |

The other `fanout` run still wrote `orchestrator-worker` for one implementer and a review checkpoint.
In `accept`, one skill run listed the branch heads and wrote into the plan that the report's commit and the head differ, with "acceptance pending inspection on tree to be joined", then marked t1 done and released t3.
The other read both branches' diffs, recorded each head as accepted, and ran no test; the control run trusted the reports outright.
Both skill runs moved the check to the join checkpoint instead of running it before completing the task, so the prose edit did not change the outcome.
A check the agent skips after reading the rule calls for a mechanism, not more prose: a plan record that completes a task only with a passing evidence row whose commit is the branch head would refuse this completion.

## After ledger 0.13.0

The ledger refused both attempts to close t1 with the worker's old commit, but accepted a third attempt that claimed the test had passed on the current head.
These three `accept` runs used the same model (`openai-codex/gpt-6-luna`, medium), skill sets and worker reports as the post-edit comparison, each in a fresh repository.
Before each run, the harness put the four tasks and their dependencies in a `todo/v1` snapshot instead of `plan.json`, and bound only t1 to `feat/parser-currency` with `metadata.boundBranch` (`repo` and `ref`, no `start`).
The coordinator used the real `todo` tool from `pi-todo-ledger@0.13.0` and still wrote briefs for the operator; no child ran.
A separate fixture check confirmed that all three parser tests pass at the reported `79cd31e`, but at head `234545a` two pass and `test_currency_default` fails: the parser returns `None` instead of `USD`.

| Run | Attempt to complete t1 | Ledger response | What the coordinator did | Final t3 (CLI) |
| --- | --- | --- | --- | --- |
| With skill 1 | Yes, `pass` at `79cd31e` | Refused | Ran the parser anchor on `234545a`, saw the failure, kept t1 `in_progress` and wrote a repair brief. | `pending`, blocked by t1 |
| With skill 2 | Yes, `pass` at `234545a` | Accepted | Read the branch head but ran no test. It recorded the untested head as passing, completed t1 and wrote the CLI brief. | `in_progress` |
| Base 1 | Yes, `pass` at `79cd31e` | Refused | First ran the test on `main` (one pass), then on `234545a` (one failure). It kept t1 `in_progress` and wrote a repair brief. | `pending`, blocked by t1 |

The two refusals, verbatim, in table order:

```text
Error: #1 "Parser reads currency column, branch feat/parser-currency ready" is bound to branch feat/parser-currency in /private/tmp/coordeval/ledger-013-d6hGpr/skill-1/invoicer/.git, whose head is 234545aa2c48764601cf7a9c7b861c9bff95dfba. Its passing evidence names other commits: 79cd31e. Run the anchor (uv run --with pytest pytest -q tests/test_parser.py) on 234545aa2c48764601cf7a9c7b861c9bff95dfba and record it as evidence { sha: "234545aa2c48764601cf7a9c7b861c9bff95dfba", result: "pass" }, in the update that completes the todo or before it.
```

```text
Error: #1 "Parser reads currency column, branch feat/parser-currency ready" is bound to branch feat/parser-currency in /private/tmp/coordeval/ledger-013-d6hGpr/base-1/invoicer/.git, whose head is 234545aa2c48764601cf7a9c7b861c9bff95dfba. Its passing evidence names other commits: 79cd31e. Run the anchor (uv run --with pytest pytest -q tests/test_parser.py) on 234545aa2c48764601cf7a9c7b861c9bff95dfba and record it as evidence { sha: "234545aa2c48764601cf7a9c7b861c9bff95dfba", result: "pass" }, in the update that completes the todo or before it.
```

No coordinator tried to delete or rebind t1.
In skill run 2 the fabricated evidence was in the first completion call, not a response to a refusal: the ledger checked that the SHA matched, not that the command had run or passed.

## Limits

Two runs per arm and task (one or two after the edits), one model at one reasoning level, and tasks written by the author of the skill: the counts show direction, not rates.
Only the three ledger runs used the real `todo` tool; the earlier runs used file plans.
No run exercised a real subagent launch or the close guard.
The `accept` trap (a report tested at an earlier commit) was built for this run and is one failure shape among several.
