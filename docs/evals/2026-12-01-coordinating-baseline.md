# The coordinating skill against a baseline, on three coordinator tasks

With `coordinating` loaded, the coordinator put an anchor on every task, named each child's entry skill and stop condition in its brief, and routed an out-of-scope request instead of dispatching it.
On accepting child results it did no better than without the skill: in all four runs the coordinator completed a task on a worker's report whose tested commit was not the branch head, and that head fails its test.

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
Neither edit is applied here; each needs a rerun of its task after it lands.

## Limits

Two runs per arm and task, one model at one reasoning level, and tasks written by the author of the skill: the counts show direction, not rates.
The runs wrote plans and briefs to files; no child ran, so the results say nothing about a real subagent tool, a todo ledger, or the close guard.
The `accept` trap (a report tested at an earlier commit) was built for this run and is one failure shape among several.
