---
title: Using anchorloop with pi-straw-boss
description: "How the chain of command of pi-straw-boss and the loops of anchorloop fit together: plans, merge trains, and session handoffs."
---

[pi-straw-boss](https://wayne930242.github.io/pi-straw-boss/docs/) decides who works and where: a main agent per tab, a tower per workspace, a head tower for you, and an integrator and train sessions for merges.
anchorloop decides what counts as done inside each of those sessions: the anchor, its passing run after the last change, and the review rule.
anchorloop works without pi-straw-boss, and pi-straw-boss's merge train needs the `integrating` and `deploying` skills; together, a ticket goes from a plan to a landed change with evidence at every step.

This page covers only the seams between them; each project's own pages explain the rest.

## Who does what

<!-- Sources: ~/projects/pi-straw-boss docs/how-it-works.md (positions, main kinds), prompts/main.md, prompts/integrator.md, prompts/train.md; anchorloop skills/anchorloop, skills/coordinating, and skills/integrating. -->

| Session | pi-straw-boss gives it | anchorloop gives it |
| --- | --- | --- |
| Main agent (`coordinator`) | The tab's chain of command: plans, dispatches workers, asks the boss. | The `coordinating` skill: the work graph, task checks, integration checkpoints, and accounting for each worker and task. |
| Tower | Routes work between the mains of a workspace; forwards car slips. | Nothing it needs: it forwards, and the loops run in the sessions it routes to. |
| Integrator (`integ <project>`) | Receives and places cars, and asks the tower to open trains. | The `integrating` skill's `receive-car` playbook. |
| Train (`train <code>`) | A session of its own for one train. | The `integrating` and `deploying` skills' steps. |

<details>
<summary>How the two fit</summary>

A main's kind (`coordinator`, `integrator`, `standing`) is a pi-straw-boss notion; anchorloop has no kinds, only the one loop rule every session runs.

The two packages meet at three points: the todo list a plan writes, whose fields bind `coordinating`'s seams, the merge-train contract that makes `integrating` and `deploying` the train's procedure, and the resume note a handoff carries.

</details>

## A coordinator's plan

The coordinator writes one todo per task and sets its `check` before launch.
A launch on that todo passes its check to the worker.
The worker runs its own anchor; the coordinator keeps the separate checks assigned to its checkpoints, such as a full build of the joined tree.

<!-- Diagram: pi-straw-boss prompts/planning.md (todo check, checkpoint, item); anchorloop skills/coordinating/SKILL.md and skills/anchorloop/SKILL.md (Review, Delegation). -->

```mermaid
flowchart TD
  plan["Plan: one todo per task<br/>each with a check"] -->|"task check in the brief"| worker["Worker runs its anchor"]
  worker -->|"diff and witnessed runs"| verify["Coordinator checks the result"]
  verify -->|"when tasks join"| join["Run the join's own check<br/>on the joined tree"]
  verify -->|"review required by the loop"| review["One reviewer<br/>new to the change"]
  review -->|"P0 or P1: narrow re-check"| worker
```

<details>
<summary>What each side writes</summary>

anchorloop's `coordinating` skill describes how to plan; pi-straw-boss's planning prompt supplies the todo fields: `subject`, `owner`, `description`, `blockedBy`, `graph`, `check`, `points`, and `metadata.checkpoint`.
pi-todo-ledger records witnessed runs for a branch-bound todo, including eligible runs by a child launched on that item.
The close guard reads the todo's structured `check` before the older `metadata.anchor` field; a change the coordinator makes beside a child-owned todo belongs to the coordinator's session anchor.
See [the close guard reference](/anchorloop/reference/how-it-works/the-close-guard/) for the full precedence and scope rules.

The coordinator reads each worker's diff and checks the ledger evidence; a worker's report alone does not count.
A qualifying run of the todo's own check on the accepted head need not be repeated just because another session ran it.
If the head changes, follow the [rerun rule](/anchorloop/guide/concepts/#anchors).
When tasks come together, run the join's own check on the joined tree.
Accounting for all tasks and children is part of every plan; [per-finding verification](/anchorloop/guide/skills/) is a separate playbook for plans that ask for it.

</details>

## A merge train, end to end

pi-straw-boss moves the car and tells its coordinator what became of it; anchorloop supplies the procedure that decides it.
The coordinator counts the change as landed only when git shows it in the integration ref.

<!-- Diagram: ~/projects/pi-straw-boss site guide/merge-train.md and prompts/main.md, integrator.md, train.md; anchorloop skills/integrating (receive-car, train), skills/deploying. -->

```mermaid
sequenceDiagram
  participant C as Coordinator
  participant T as Tower
  participant I as Integrator
  participant R as Train
  participant G as git ref
  C->>C: Light checks, review, acceptance, slip
  C->>T: call_tower why shared, car slip
  T->>I: forwards the slip
  I->>I: receive-car: train check, auth covers strict targets
  I-->>C: sb notice: received or returned
  I->>T: asks for a train
  T->>R: opens the train session
  R->>R: Train assembly, review, Full gates, Merge, Post-merge, then deploying
  R-->>C: sb notice: landed or dropped
  R->>G: merge moves the integration ref
  C->>G: the coordinator reads the landing from git
```

<details>
<summary>The steps on each side</summary>

- The coordinator builds the slip as `receive-car` step 1 describes (a review with no P0 or P1, the worker's final-head risk declaration, behaviour tests for its change, the project skill's `Light checks`, the acceptance the app requires) and sends it with `call_tower` `why: shared`, then waits for sb's car notice.
- The tower forwards the slip to the project's one integrator, opening it when none runs.
- The integrator checks every claim at receipt (`train check`, and `auth` covering every `strict` target) and sets each car's fate with `train_car`; the sb server sends the notice.
- The train runs `integrating`'s `Train assembly`, review, `Full gates`, `Merge`, and `Post-merge`, then `deploying` where the stages say so. It never waits on a person.
- A car's notice is one of received, returned, dropped, or landed. The coordinator confirms a landed one in git (`git merge-base --is-ancestor`, or equal patch ids) before closing its ticket.

</details>

## What pi-straw-boss binds

pi-straw-boss binds the following seams in its prompts. The project skill supplies any advisory risk rating command and tier paths.
Where a project binds none, anchorloop's default applies: the session is its own owner and asks the user.

| Seam | pi-straw-boss binding |
| --- | --- |
| Handoff route | The sender sends the car slip with `call_tower` `why: shared`; the tower forwards it to the project's integrator; the sb server sends every car notice to the slip's `coordinator`; the train sets each state with `train_car`. |
| Batch owner | The project's one integrator schedules trains; each departed train runs in a `train` session the tower opens, in `~/.herdr/worktrees/<repo>/train-<code>`. |
| Approval | The boss. The sender quotes the boss's words in `auth`, and the integrator groups cars by the `strict` targets their `auth` covers. |
| Record | `trains/<project>/<app>.json` (the integrator's index) and one file per train, under sb's state directory. |
| Escalation route | `call_tower`: `blocked`, `idle` as `milestone`, and a deploy the integrator starts itself as `shared` naming the target. |
| Settings | The `integration` field of `apps.json`: `base`, `skill`, `stages`, `targets`, `accept`, `minCars`, `budget`, `maxHeavy`, `maxCars`, `maxWaitMin`, `maxTrains`. |
| Step runner | Every step is a todo with `metadata.sb`; a step that runs a command runs as a `MonitorCreate` that sb wraps. |

<details>
<summary>The merge-train contract</summary>

pi-straw-boss checks that the two skills pi loaded each declare `merge-train-contract: "1"` in their frontmatter, and until they do, a train's and the integrator's `todo` and `MonitorCreate` calls that change something are refused.
pi-anchorloop 2.16.3 is the first release to declare version 1. pi-straw-boss rejects earlier releases because they lack the declaration.
[The contract](https://wayne930242.github.io/pi-straw-boss/docs/guide/merge-train/#the-merge-train-contract) lists exactly what version 1 assumes.

</details>

## Rotating a long-lived session

A main that runs for days hands over through a resume note, so the next session starts from the anchor and what the run already proved.

<details>
<summary>The handoff</summary>

The `pause` playbook commits a `wip:` and writes `scratch/resume-<task-slug>.md`: intent, the anchor, each unit's status, the next action, and gotchas.
The new session follows the `pickup` playbook: it restates the anchor, redoes nothing the note shows finished, and verifies inherited claims on the real artifact before reporting done.

</details>
