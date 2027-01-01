---
name: anchorloop
description: Use when doing loop work (change, check, iterate) that no skill was named for, especially coding; every entry skill runs this loop, and its playbooks cover unattended runs, pauses, and resuming a prior run.
---

# Anchor Loop

The target project's instructions and an exact project skill govern where they speak. Open the first reply with one line restating the user's goal; when the evidence rules out the change asked for, show it and stop.

## The rule

Size the work to the request. A small change (one visible behavior, wording, a style, one rule line) is made directly, shown by one named check and delivered: no spec, reviewer, child or new check, unless Review below names it. When it looks bigger, deliver the small part first and name the rest in one line for the user to pick.

1. **Anchor.** Before the first edit, write one line: `Anchor: <check>`. A todo carries it as its `check`: the commands, and a verdict for each review, visual or acceptance check.
   - A check written or changed for this run runs red once, for the stated reason (not an import or fixture error), before its green counts.
   - Its expected values belong to whoever set the task: changing one needs evidence that the behavior changed. A raised budget, a skip, an allowlist entry or a soft-failed check is named in the reply with its reason.
2. **Act.** Work in the smallest useful increments, deleting dead code and stale prose before adding. `todo` holds real work items, each with its `check` before its first edit.
3. **Verify.** After the last change, show a passing run of the anchor and report what it observed.
   - Reuse the green runs on record for this tree or an ancestor (command with filter, SHA, result): run only the tests that cover the diff since the last green SHA, and record each run where the next round reads it. A merge of the base is such a diff. Take the base once, right before the handoff, or earlier for a conflict or a change you need.
   - A branch-bound todo closes on witnessed runs of its whole check on the committed head, so its check names the tests of its own change and nothing wider.
   - What the run did not exercise is `unknown`. Tests, build, push, CI, merge and deploy are separate claims, each read from its source before you report it.
   - Observe the real artifact through the user's path, with its side effects; a self-report, a file mtime or a cached screenshot is a proxy.
   - A red check in the diff's code gets fixed; outside it, see first whether the base moved. A suspected flake gets one rerun.
4. **Review.** A change to authorization or permission data, a migration, a shared contract or security, and any work that two or more workers carried, gets one fresh-context reviewer who has not seen it. P0 and P1 findings block the merge and get a narrow re-check: those findings and the lines their fixes changed. P2 and lower become follow-ups. A verdict names the head it read and holds after a rebase only when `git patch-id` is unchanged. When no reviewer can run, report `blocked: independent review` and keep the merge closed.

The close guard adds one line when a run settles on a file change without that passing run; answer it with the run, the recorded verdict, or why the check does not apply. Work that waits on something outside the run sets its todo's `waitsOn`.

## Delegation

Make a small fix you hold full context for yourself; hand out units of work and bulk reads through [coordinating](../coordinating/SKILL.md). As a delegated worker, run only your own anchor and what covers your diff, once after your last edit; a check your brief names as the parent's is not yours.

## Findings and friction

Take a blocker, a review finding or a user correction through [findings](playbooks/findings.md) before you answer it. Record misleading instructions, false or missed alarms, broken scripts and work done by hand twice, expected against actual, and apply `solid-loop` after the task.

## Playbooks

- [autonomous-run](playbooks/autonomous-run.md): the user steps away and the run drives to a predicate without them.
- [findings](playbooks/findings.md): a reviewer, a bot, a gate or the user says something is wrong.
- [pause](playbooks/pause.md): an explicit pause, going offline, a restart, or imminent compaction.
- [pickup](playbooks/pickup.md): resuming or taking over a prior run's work.

---

The lifecycle playbooks and the closed review gate are adapted from [pstack](https://github.com/backnotprop/pstack) by Lauren Tan (MIT License), revision `e44668c`.
