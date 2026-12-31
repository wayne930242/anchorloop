---
title: Skills
description: The skill tree, what each entry skill anchors on, its playbooks, and the shared skills they call.
---

Every main task type enters through its own skill, picks a playbook, and runs the shared loop.
`anchorloop` holds what is true for every task; each entry skill names the anchor for its task type and indexes its playbooks.

## The skill tree

```text
anchorloop            loop card · playbooks: autonomous-run, pause, pickup
├─ answering        explain · compare
├─ investigating    research · diagnose
├─ inspecting       diff-review · qa-release
├─ coding           bug-fix · feature · refactoring · perf · prototype · registered-flow · state-model · testing · property-check  (+ Mini SDD)
├─ coordinating     graph · plan · checkpoints · briefs · accept · insert  (+ seams, optional verification)
├─ integrating      receive-car · train · urgent-car  (+ seams)
├─ deploying        deploy · rollback
├─ writing          draft · tighten · comments · pr-description
├─ visual-designing compare · refine · motion  (+ canvases, measure script)
└─ solid-loop       apply-friction · author-skill · bootstrap · write-guard
shared              grilling · domain-modeling · human-feedback (uat · uat-like-human) · agent-terse
```

The tree shows which entry skills exist and the playbooks each owns. Entry skills also call each other and the shared skills at fixed points:

<!-- Diagram: the cross-references found in coding/SKILL.md, writing/playbooks/draft.md, grilling/SKILL.md, visual-designing/SKILL.md, human-feedback/SKILL.md, anchorloop/SKILL.md, coordinating/SKILL.md, and integrating/playbooks/train.md. -->

```mermaid
flowchart LR
  loop["anchorloop<br/>every entry skill runs its loop"]
  loop -.->|"friction"| solid["solid-loop"]
  loop -.->|"briefs"| terse["agent-terse"]
  coordinating -.->|"briefs"| terse
  coordinating -.->|"handoff: car slip"| integrating
  integrating -->|"deploy stage"| deploying
  integrating -.->|"train review"| inspecting
  coding -.->|"spec first: decide"| grilling
  writing -.->|"draft"| grilling
  grilling -.-> domain["domain-modeling"]
  visual["visual-designing"] -.->|"review pages"| feedback["human-feedback"]
  coordinating -->|"new screen or layout"| visual
  visual -->|"accepted frames"| coding
  feedback -.->|"friction"| solid
```

## Entry skills

An entry skill's anchor is the check its task type is held to.
A playbook has an ownership line, numbered steps, and a `Reply:` line that sets what the final report contains.

| Skill | Anchor | Playbooks |
| --- | --- | --- |
| `coding` | The tests that assert the touched files and the project's fast tree-wide checks. Shared code changes also check their callers. | `bug-fix`, `feature`, `refactoring`, `perf`, `prototype`, `registered-flow`, `state-model`, `testing`, `property-check` |
| `investigating` | The exact question and its completion boundary: answered, or the missing evidence named precisely. | `research`, `diagnose` |
| `inspecting` | Every scoped item has a verdict and its evidence. | `diff-review`, `qa-release` |
| `answering` | Every material claim carries its source and evidence grade. | `explain`, `compare` |
| `writing` | A reader without the conversation's context: a fresh subagent can say what the text asks of its reader. | `draft`, `tighten`, `comments`, `pr-description` |
| `visual-designing` | The person's `visual` pass on rendered frames. The build starts from the accepted frames' path. | `compare`, `refine`, `motion` |
| `coordinating` | The plan closed: every task complete on its promised outcome or reported blocked or dropped, every checkpoint's anchor passing on the tree it accepted, and every child accounted for as done, replaced, or dropped. | `verification` (optional); six seams a host binds |
| `integrating` | Passing full gates and a review with no P0 or P1 cover the merged head, including any results retained by a [`same` re-cut](/anchorloop/guide/merge-train/). Each car's approval is quoted. | `receive-car`, `train`, `urgent-car` |
| `deploying` | Each target runs the version that was shipped, read from the target, with its approval quoted. | `deploy`, `rollback` |
| `solid-loop` | The validator is clean and every edited section passes the no-op test. | `apply-friction`, `author-skill`, `bootstrap`, `write-guard` |

<details>
<summary>`coding`: premises for reviewed changes, and Mini SDD when a spec comes first</summary>

A change the loop sends to review writes three to five premises before the first edit, and the reviewer tests each against the code.
When the user asks for a spec, or a user-owned trade-off blocks the design, `coding` follows `MINI-SDD.md`: a `docs/specs/<date>-<slug>/` folder with `decision.md`, `spec.md`, `design.md`, and `verification.md`, where the spec waits for the user's approval before any production edit.
The `registered-flow` playbook puts a record's status transitions in one registered definition, with a single writer, a chart and tests derived from it, and a check that fails on a write outside it.
The `state-model` playbook checks a flow whose rules turn on how actors' retries, restarts, or timeouts interleave as a TLA+ model whose bug paths become red tests; `coding` offers it at a design checkpoint and runs it when the user agrees, since it costs two to three times the tokens of the change.

Use `testing` to keep the suite small: one proof per behavior at the lowest layer that catches the fault, only affected tests per change, the gates once per release or train, large tests only for a minor or major release, and no test removed until another is shown to catch its fault. Coverage is neither a target nor a gate. It favors small releases that are quickly undone over longer gates: only what cannot be taken back waits for more proof.

Use `property-check` to test agreed rules against generated inputs or seeded simulations of the real code.

</details>

<details>
<summary>`coordinating`: check findings as they arrive</summary>

Every coordinated plan accounts for tasks, children, and checkpoints.
Choose [progressive verification][verification] when the plan explicitly calls for broad search and an independent attempt to disprove each finding.
Pin a revision and list every search slice up front, including slices expected to return nothing.
As findings arrive, assign each distinct claim to a checker outside the finder pool while other searches continue.

In a checkout of the repository, run this from `skills/coordinating`:

```sh
node scripts/verify.mjs < references/verification.json
```

Two searches report the same quoted-field bug, so `ready` lists `quoted` once, alongside `empty` for the separate empty-column finding.
`gaps.sources` still lists `csv-export`.
The playbook shows how to append a counterexample for `quoted` to a scratch copy and rerun the helper: only `empty` remains ready, and the missing search still appears in `gaps.sources`.
The helper reads one task snapshot and reports coverage, evidence references, elapsed time, and totals for work, waits, and estimated spend, with missing inputs marked.
It records no witnessed runs and grants no approval; the joined-tree check, required review, and final gate still apply.

[verification]: https://github.com/wayne930242/anchorloop/blob/master/skills/coordinating/playbooks/verification.md

</details>

<details>
<summary>`visual-designing`: frames as SVG, measured and reviewed</summary>

The skill has agents draw UI comps, native app or web screens, and purely visual pieces as hand-written SVG frames.
A script that drives `agent-browser` (Node) measures them for overflowing text, overlaps, small tap targets, and state-layer shifts.
The frames are rendered to PNG for the agent's own check, then handed to a person on a `show_doc` review page to choose a direction or accept each frame.
A flow is a sequence of frames, and a transition or loading state is a looping animated SVG.

</details>

## Shared skills

Entry skills call these when a task needs them:

- `grilling` resolves decisions the user owns, in rounds of numbered questions with a recommended answer each.
- `domain-modeling` reconciles the user's language, the project's glossary, and the code, and records terms and ADRs.
- `human-feedback` turns a person's reaction to working output into an evidence-backed root cause, and runs UAT: an agent checks the changed screens, another tries a complex new design with an ordinary person's intent (or any product when you ask), and the page reaches the person once their P0 and P1 findings are fixed.
- `agent-terse` governs text only agents read: briefs, reports, and agent messages.

## Lifecycle playbooks

`anchorloop` carries three lifecycle playbooks that wrap an entry playbook:

- `autonomous-run`: the user steps away and the run drives to a predicate without them.
- `pause`: an explicit pause, going offline, a restart, or imminent compaction.
- `pickup`: resuming or taking over a prior run's work.
