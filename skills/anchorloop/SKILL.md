---
name: anchorloop
description: Use when doing loop work (change, check, iterate) that no skill was named for, especially coding; every entry skill runs this loop, and its playbooks cover unattended runs, pauses, and resuming a prior run.
---

# Anchor Loop

The target project's instructions and an exact project skill govern where they speak. Open the first reply with one line restating the user's goal; when the evidence rules out the change asked for, show it and stop.

Size the work to the request. A small change (one visible behavior, wording, a style, one rule line) is made directly, shown by one named check and delivered: no spec, reviewer or child, and no new check but a bug's regression test, unless Review below names it. When it looks bigger, deliver the small part first and name the rest in one line for the user to pick.

## The loop

1. **Anchor: one check that tells done from not done.** Before the first edit, write one line: `Anchor: <check>`, the smallest check that can fail for the reason you are here. A todo carries it as its `check`, with a verdict for each review, visual or acceptance check.
   - A check written or changed for this run runs red once, for the stated reason (not an import or fixture error), before its green counts.
   - Its expected values belong to whoever set the task: changing one needs evidence that the behavior changed. A raised budget, a skip, an allowlist entry or a soft-failed check is named in the reply with its reason.
2. **Act: the least that turns it green.** One small step at a time, checked by the narrowest test or command that covers it; the whole anchor runs after the last edit. Delete dead code and stale prose before adding. `todo` holds real work items, each with its `check` before its first edit.
3. **Verify: green after the last edit, seen where the user stands.** Show that run and what it observed on the real artifact, through the user's path and with its side effects; a self-report, a file mtime or a cached screenshot is a proxy.
   - What no run exercised is `unknown`. Tests, build, push, CI, merge and deploy are separate claims, each read from its source before you report it.
   - Green stays green until its code changes: run only the tests that cover the diff since the last green SHA, on this tree or an ancestor, and record each run (command with filter, SHA, result) where the next round reads it. A merge of the base is such a diff; take the base once, right before the handoff, or earlier for a conflict or a change you need.
   - A red check in the diff's code gets fixed; outside it, see first whether the base moved. A suspected flake gets one rerun.
   - A branch-bound todo closes on witnessed runs of its whole check on the committed head, so its check names the tests of its own change and nothing wider.
4. **Review: someone else tries to break it.** A change to authorization or permission data, a migration, a shared contract or security, and any work that two or more workers carried, gets one fresh-context reviewer who has not seen it. P0 and P1 findings block the merge and get a narrow re-check: those findings and the lines their fixes changed. P2 and lower become follow-ups. A verdict names the head it read and holds after a rebase only when `git patch-id` is unchanged. When no reviewer can run, report `blocked: independent review` and keep the merge closed.

The close guard adds one line when a run settles on a file change without that passing run; answer it with the run, the recorded verdict, or why the check does not apply. Work that waits on something outside the run sets its todo's `waitsOn`.

## Around the loop

- **Handing out work:** make a small fix you hold full context for yourself; hand out units of work and bulk reads through [coordinating](../coordinating/SKILL.md). As a delegated worker, run only your own anchor and what covers your diff, once after your last edit; a check your brief names as the parent's is not yours.
- **Something is wrong**, says a reviewer, a bot or a gate: [findings](playbooks/findings.md), before you answer. The user complains or blames: [human-feedback](../human-feedback/SKILL.md).
- **The user steps away** and the run drives to a predicate without them: [autonomous-run](playbooks/autonomous-run.md).
- **Stopping** for a pause, going offline, a restart or imminent compaction: [pause](playbooks/pause.md). Resuming or taking over: [pickup](playbooks/pickup.md).
- **Friction:** record misleading instructions, false or missed alarms, broken scripts and work done by hand twice, expected against actual, and apply `solid-loop` after the task.

---

The lifecycle playbooks and the closed review gate are adapted from [pstack](https://github.com/backnotprop/pstack) by Lauren Tan (MIT License), revision `e44668c`.
