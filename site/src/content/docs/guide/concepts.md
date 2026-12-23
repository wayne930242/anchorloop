---
title: Concepts
description: The one loop rule, anchors, the review rule, the close guard, and how friction gets fixed.
---

anchorloop has two halves.
The skills tell an agent how to work: one entry skill per kind of task, each with playbooks, all running the same loop.
Two small extensions catch what is cheap to catch in code: a close without a passing anchor run, and a skill file that drifts.

## The loop

Every task runs one rule: state the check, change, show it passing.

<!-- Diagram: "The rule" in skills/anchorloop/SKILL.md and pi/close-guard.ts. -->

```mermaid
flowchart TD
  anchor["Anchor<br/>one line before the first edit:<br/>Anchor: the check"] --> act["Act<br/>smallest useful<br/>increments"]
  act --> verify["Verify<br/>a passing run of the anchor<br/>after the last change"]
  verify -->|"red check: fix"| act
  verify -->|"auth, migration, contract,<br/>security, or 2+ workers"| review["Review<br/>one reviewer new to the change"]
  review -->|"P0 or P1: narrow re-check"| act
```

<details>
<summary>What each step asks for</summary>

- **Anchor.** Before the first edit the agent writes `Anchor: <check>`, with each command in backticks, or the review or person's verdict that observes the result. A todo can carry the anchor as its `anchor` or `metadata.anchor`, or as a structured `check` when pi-todo-ledger is installed.
- **Act.** Small increments through the project's native practices, deleting before adding. Delegate units of work; the session that holds the request keeps the anchor and the reply.
- **Verify.** After the last change, show a passing run of the anchor and report what it observed. A requirement the anchor did not exercise is `unknown`, whatever other checks show.

</details>

## Anchors

An anchor is the exact check that observes the result, and it is chosen before the first change.
Run a new or changed check first and show that it fails for the reason the check is meant to catch.
Before rerunning, collect the recorded passes for this tree or an ancestor, with each command, its filters, and its commit.
Use those passes to decide what must cover the diff since the last green commit.
With pi-todo-ledger, closing a branch-bound todo requires evidence for the whole check on the current committed head.
The ledger counts command runs it witnessed in the completing session or in a child that session launched on the todo.
A pass on an ancestor helps narrow the rerun, but on its own does not count as a pass on the current head.

<details>
<summary>Gate changes are not fixes</summary>

Raising a budget, adding an allowlist or ignore entry, skipping or xfailing a test, and disabling or soft-failing a check are gate changes.
The reply names each with its reason for the user to accept, and puts them before the reviewer too, because the author is the one who wants green.

</details>

## Review

A change that touches authorization or permission data, a migration, a shared contract, or security, and any work that two or more workers carried, gets one fresh-context reviewer who has not seen the change.
P0 and P1 findings block the merge and get a narrow re-check of those findings and the lines their fixes changed; P2 and lower become follow-ups.

## The close guard

When a run settles after a file change with no passing run of the backticked anchor since, the close guard adds one line to the session, such as ``anchorloop: no passing run of `pytest -q` after the last change.``
The line never starts a turn; the agent answers it with the run, or with why the anchor does not apply.
[The close guard](/anchorloop/reference/how-it-works/the-close-guard/) lists exactly what counts.

## Friction is fixed at its root

For bad instructions, checks, scripts or repeated manual work, the agent notes expected and actual, and `solid-loop` fixes the cause after the task.

<details>
<summary>How `apply-friction` acts</summary>

- **Check or script** (miss, false alarm, opaque error, slow or broken, done twice by hand): a regression runs red on the case, then the check or script is fixed or added.
- **Instruction**: false lines are corrected or deleted, gaps placed; prose states why no mechanism works.

</details>
