---
title: Merge trains and deploys
description: How reviewed branches enter a shared branch as one train, how a train deploys, and what a host or project binds.
---

Several authors' reviewed branches (cars) enter a shared integration branch as one train: one assembly, one review of the result, one run of the heavy gates, one merge.
Each author's gates stay light, because a full suite run per car repeats the same minutes on code the train runs again.
The `integrating` and `deploying` skills carry this procedure for any project; the project's own skill supplies the concrete checks.

## A train, start to finish

<!-- Diagram: skills/integrating/SKILL.md (Stages, After the train) and its playbooks receive-car.md and train.md, skills/deploying/playbooks/deploy.md and rollback.md. -->

```mermaid
flowchart TD
  slip["Car slip<br/>review, light checks,<br/>risk declaration, approval in auth"] --> recv["receive-car<br/>the owner checks every claim"]
  recv -->|"a field missing or false"| back["Returned to its author"]
  recv --> depart["Depart<br/>lane free, Load allows,<br/>pipeline not red"]
  depart --> assemble["Assemble train/code<br/>merge --no-ff each car,<br/>then Train assembly"]
  assemble --> review["Fresh-context review<br/>of the assembly"]
  review --> gates["Full gates, once per train"]
  gates -->|"red: drop the guilty car"| assemble
  gates -->|"green"| merge["Push pre-dev/code,<br/>Merge, Post-merge"]
  merge --> deploy["deploy stage, when declared<br/>per target: dry run, deploy, Deploy verify"]
  deploy -->|"a target fails"| rollback["rollback"]
  merge --> landed["Landed notice to each coordinator"]
  deploy --> landed
```

<details>
<summary>The steps behind each box</summary>

- **Slip.** A car enters only with a complete slip: its tickets, branch, head SHA, review verdict, light checks, migrations, lane, deploy targets, `departs` line, acceptance evidence, and the approver's words in `auth`; optional `then:` lines name what its author still does after the landing. With a `budget`, the slip also needs the worker's `risk:` declaration at that head. The coordinator re-declares after review commits and notes any widened scope. The owner checks the declaration rather than rating the car, and records a one-tier bump for a retake. In either lane, a coordinator may send a test-only fix after reading its whole diff and recording the fixed tests failing before the change and passing after it. The fix preserves each assertion's scope and strength and confines the diff to test paths.
- **Depart.** The train leaves when its app's lane is free, subject to each car's `departs` line, `Load`, and a non-red pipeline. A lone car can leave at once with `maxWaitMin` set to 0. Without a `budget`, take ready cars in arrival order up to `maxCars` (default 4). With a `budget`, `maxCars` defaults to 32. Start with up to `minCars` ready cars (default 4), swapping excess heavy cars for later non-heavy cars only when the floor still rides. Beyond the floor, skip heavies over `maxHeavy` and add cars in arrival order, stopping at the first that would exceed `budget` (light 1, medium 2, heavy 4).
- **Assemble.** On a local `train/<code>` from the latest base, merge each car with `--no-ff` in arrival order. A plain conflict is resolved and logged; a semantic conflict goes back to the later car.
- **Review and gates.** Review interactions between cars, conflict resolutions, and migration order. Use one fresh reviewer up to about 2,000 changed lines, excluding tests and generated files; above that, split by shared files or module and add a seam reviewer. All reviewers read the same head. For a test-only fix sent with `review: author's read (test-only)`, this reviewer also reads the whole car diff and returns it if it falls outside the test-only rules. `Full gates` then run once per train. On red, bisect for at most the ceiling of log₂ of the car count, then rebuild without the guilty car.
- **Merge.** `pre-dev/<code>` is pushed only after green gates. By default, a train holds its app's lane from assembly through `Full gates`, not through merge or deploy. The next train can assemble and be reviewed while its predecessor merges or deploys. Re-cut after that merge reaches the base, review the delta if no new conflict arose, and run `Full gates` on the re-cut head. Merge only after the previous train's `Deploy verify` passes, when that stage applies.
  - **Stacked overlap.** With `integration.overlap: 1`, one train can assemble, review and run `Full gates` atop its predecessor's ready but unmerged head.
    It holds the lane until it re-cuts: after the predecessor merges, a `run` step fetches the base and merges its tip into the stacked head with `git merge --no-ff` before any `pre-dev/<code>` push.
    Gates and review stand only for a `same` tree apart from `recutIgnore`; otherwise rerun the gates and review the delta.
    A broken stack starts a new round on the base.
- **Recheck a changed head.** Outside the `same` re-cut exception, a dropped or reverted car sends the new head through assembly and a review of the delta.
  Run `Full gates` on the new head for what changed since the last green head; if a gate was red or unfinished, include its failed and unrun tests as well.
- **Urgent car.** The approver's explicit "first", a P0 fix in a live target, or a fix-forward for a red integration branch qualifies a car to jump the queue. It still gets review and gates.

</details>

## Deploying

A deploy ships every car in the train at once, and a target someone depends on takes the change at once.
Order, approval, and verification are per target, because one target's success says nothing about the next.

A target is done when it runs the shipped version, read from the target as the project skill's `Deploy verify` shows it.
A green job, an accepted request, or a finished monitor is not done.

<details>
<summary>Deploy rules and rollback</summary>

- Before an `rsync --delete`, list the runtime files the target holds and confirm each is excluded.
- Have a green run of the project's gates before any deploy, with the large tests only for a minor or major release; inside a train, `Full gates` on the merged head is that run.
- On production and other live targets, run the dry run (Ansible `--check` or the tool's equivalent) first and read what it plans.
- Before a destructive sync, verify the target directory exists and is non-empty.
- One train at a time per target: a later train waits for the earlier one's `Deploy verify` there.
- A target is `auto` or `strict` by the settings (unlisted: `strict`). An `auto` target takes every train; a `strict` one takes only cars whose `auth` names it, checked at receipt, so a train never asks.
- A failed target goes to `rollback`: read its state, roll back as `Deploy` says, verify that it runs the previous version, return the car as a red one, and record each target's version in the ledger.
- A revert after landing goes as its own train through review, gates, merge, and deploy.

</details>

## What a host or project binds

`integrating` and `deploying` leave eight places open, called seams, where a host or a project decides who, where, or how.
An unbound seam takes its default: the session is its own batch owner and record keeper, and it asks the user before any merge to a shared branch or any deploy to a target not marked `auto`.

| Seam | Decides |
| --- | --- |
| Handoff route | How a car slip reaches the batch owner and how answers come back, and who closes landed tickets. |
| Batch owner | Who assembles, gates, merges, and deploys, and where its worktrees live. |
| Approval | Who authorizes a merge and each deploy target. |
| Record | Where the ledger lives. |
| Escalation route | Where `blocked`, `idle`, and deploy announcements go. |
| Settings | The integration branch, stages, targets, and thresholds. |
| Risk rating | The project skill's optional advisory rating command and tier paths. |
| Step runner | How steps are recorded and how a step that runs a command is started and reported. |

A host binds them with one `## Seam bindings` block in its session instructions, one line per seam; the project's instructions may hold one too, and the session's line wins per seam.
A binding whose mechanism the session cannot reach is a blocker, reported through the escalation route.

<details>
<summary>The project skill's headings</summary>

The project's own skill holds every concrete check, found by these headings exactly as written.
`Light checks`, `Full gates`, and `Merge` are required, and so is each heading of a declared stage.
When one is missing, the owner does not depart and escalates `blocked`, because a guessed section runs checks nobody chose.

| Heading | Holds |
| --- | --- |
| `Light checks` | The checks to run before handoff and how to report them. |
| `Train assembly` | Project steps after the cars are merged and before the gates, such as migration reordering. |
| `Full gates` | The checks every train runs, the large tests that run only for a minor or major release, how to find the guilty car on red, and which failures may be rerun as flakes. |
| `Merge` | How the train enters the integration branch. |
| `Post-merge` | What to watch after the merge, and the steps for closing tickets. |
| `Deploy` | Stage `deploy`: how the train reaches each target, in what order, and how a failed one is rolled back. |
| `Deploy verify` | Stage `deploy`: what shows a target runs the train's own version. |
| `Acceptance` | Which kinds of `accept` apply to which cars, and where each is run. The owner does not run it. |
| `Urgent lane` | Optional: when a car may jump the queue. |
| `Load` | Optional: the project's lock name and load thresholds. |

Settings keys are `base`, `stages` (`merge` first, then optionally `deploy`), `accept`, `targets` (each `auto` or `strict`), `minCars`, `budget`, `maxHeavy`, `maxCars`, `maxWaitMin`, `maxTrains`, and `skill`.

</details>

## After the train

When a car has no stage left, its coordinator is told: "landed in `<version>`, your commit is `<sha>`".
The Handoff route can name a ticket closer, such as the work-order writer. By default the coordinator closes; the owner substitutes only if the coordinator's session is gone.
When the queue is empty and no stage runs, the owner escalates `idle` and the host closes it.
