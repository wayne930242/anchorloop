---
name: coordinating
description: Use when you hand work out to subagents or workers instead of doing it yourself, or it splits into several loops, such as acting as a main or coordinator agent, planning tasks, choosing what runs in parallel, writing briefs, accepting children's results, or taking work the user adds mid-plan.
metadata:
  coordination-contract: "1"
---

# Coordinating

Run the loop in [../anchorloop/SKILL.md](../anchorloop/SKILL.md). The anchor is the plan closed: every task complete on its promised outcome or reported blocked or dropped, every checkpoint's anchor passing on the tree it accepted, and every child accounted for as done, replaced, or dropped.

The coordinator owns the work graph and its checkpoints, and each child owns its own loop. It edits only a small fix it holds full context for, because a coordinator buried in one task stops placing the rest.

## Seams

Read [seams](references/seams.md) first. Use each binding, else its default: "the plan", "start a child", "the result route", "the approver", "capacity", and "escalate".

## 1. Choose the graph

Take the first that fits, and name it in the plan:

- **single-loop**: one bounded task, for you or one child, with its anchor. Small tasks of one repository that are open or next in line share one review, one gate run on their joined tree, at most one PR, and one release.
- **fan-out/fan-in**: independent branches run in children, and one checkpoint joins their results. For explicit per-finding checks, see [progressive verification](playbooks/verification.md).
- **orchestrator-worker**: several children, each owning one app's or area's task end to end, with dependency edges between tasks.

A review is a checkpoint, not a graph.

## 2. Write the plan

One task per unit of work, written before its child starts:

- **Outcome**: what the task promises (branch ready, car landed, deployed). A child's exit, a passing check, a finished review, and a landed change are distinct facts; the task completes only on its own.
- **Owner**: the child, or you.
- **Dependencies**: the tasks whose output or landed change it needs. Serialize only on a real dependency or shared files; run the rest in parallel within capacity. For three or more near-identical units, run one through brief, report, and check first.
- **Anchor**: the lightest check that fails today. For a new screen or a change to a layout, visual direction, or visible flow, the design task's check is the person's `visual` verdict. Block a separate build task on that pass and name the accepted frames' path in its brief.
- **Checkpoint**: `own`, or the checkpoint task that accepts it.
- **Detail**: the app, a parallel writer's isolated checkout, and the exact path of any artifact a dependent reads.
- **Wait**: a task waiting on a person or a time names it in the plan, and a scheduled check of yours ends the wait, so no stale notice wakes you.

The command anchor is the smallest red-first test, UI checks included, with the project's fast tree-wide checks (`coding`'s Anchor); the project's gates and builds run once, at the release or train checkpoint. A CI run that a push or PR starts is a gate run.

## 3. Place checkpoints

Checkpoint where two or more loops join, where anchorloop's Review asks for one, and before an irreversible or outward step (merge, deploy, publish, handoff to another owner); the host or user places the rest. Each is its own task, dependent on its contributors, with an anchor that runs on the joined tree, can fail before the change, and covers the diff since the last green. Reuse contributors' green runs on the accepted tree. Where the project batches merges into a train, the handoff checkpoint is the car slip: carry the worker's final-head risk declaration and re-declare after review commits ([receive-car](../integrating/playbooks/receive-car.md)).

## 4. Brief and start

Before offering the user a choice, read the owning app's instructions and its architecture and UI rules, drop the options they forbid, and quote the rule that settles a design in the brief. Ask the approver before blocked work: a requirement is unclear or contradicts the architecture, or a step needs authorization (a shared merge, a deploy). Otherwise start the ready tasks and revise the plan without asking for confirmation.

Choose the entry skill by task; the host supplies the role.

| Task | Role | Entry skill |
|---|---|---|
| Design a screen, layout, visual direction, or flow | designer, else worker | `visual-designing` |
| Build accepted frames or change code | worker | `coding` |
| Write prose | writer, else worker | `writing` |
| Read prose without editing or review a change | reader or reviewer, respectively | `inspecting` |
| Try one intent on a complex new design (UAT step 1 defines it), or when the person asks, knowing nothing of the change | fresh worker | `human-feedback` (uat-like-human) |
| Check the looks and sense of the screens a change touched (the checker reports; the person accepts) | visual QA, else worker | `human-feedback` (UAT step 2, Screens only) |
| Investigate | scout | `investigating` |
| Coordinate or plan | coordinator or planner | `coordinating` (planner returns the plan after section 3) |

Write the brief in English by [agent-terse](../agent-terse/SKILL.md)'s fields, and add the entry skill, the `Anchor:` line, the checkpoints you keep, and a stop condition. End it with: when a decision its quoted authorizations do not cover is needed, or a rule it follows says to ask first, return the question through the result route and stop.

## 5. Accept results

As each result arrives:

1. Read the child's log and diff against its base. Close it as anchorloop's Verify says; only the ledger's witnesses of your runs and the child's count, never its report.
2. Complete the task only on that outcome, then start every task it unblocked, within capacity.
3. Give follow-up work to a fresh child with the original brief and every later directive; resume one only for state it alone holds. A failed or cancelled child: mark its dependents blocked and escalate what comes next.
4. A child's question: answer within the authorizations you hold, else take it to the approver, and send the answer back through the result route.

## 6. Take inserted work

When the user adds work mid-plan:

- Inside your scope, add a task quoting the user verbatim. Outside it, escalate it as a route request.
- Finish the current step at a safe boundary, then take the insert first; leave displaced tasks pending with a note.
- Keep running children going. Stop or redirect one only when the insert shares its files or invalidates its brief, and record that dependency in the plan.
- Tell the user in one line where the insert went.

## Done

Every task landed or reported blocked, every worktree removed once it shows no uncommitted or unmerged work and no process has its cwd there, and the plan record cleared.
