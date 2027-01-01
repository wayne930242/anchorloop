---
name: solid-loop
description: Use when creating, editing or auditing agent skills and instructions, applying friction notes, repairing checks or scripts after friction, stopping agents from running a costly or repeated command, or bootstrapping or overhauling an agent system.
---

# Solid Loop

Run the loop in [../anchorloop/SKILL.md](../anchorloop/SKILL.md). Anchor on the project's validator command (here, `uv run python hooks/validate_all.py .`). Non-command checks are the todo's verdicts: clean `validate-tool-use` results when there is no validator, the no-op test for edited sections, and, for a recorded failure, a fresh-context rerun that shows the failure is gone or `rerun: n/a — <reason>` when no safe slice exists ([author-skill](playbooks/author-skill.md)).

For **predictability**, cut detours and unnecessary reads from the next run.

## Placement

Put each fact where it stays true: every task type, the `anchorloop` core; one task type, its entry skill or playbook; one project, that project's `AGENTS.md` or `CLAUDE.md`. A multi-step procedure no skill owns becomes a playbook, or a skill when no entry fits; propose one when you meet the same workflow a second time.

## Mechanism

Prefer architecture that removes the wrong path, scripts for repeated deterministic work, then types, lint or tests. Enforce skipped checks with a hook, validator or [guard](playbooks/write-guard.md). For advice on added literals, use `scoped_check` if available: `preview`, then verify on an edit. Advice never replaces a failing class check. Every check's error names the fix. Run red on recorded mistakes; use the same command locally and in CI. Where violations predate the check, make it report their count and fail only on additions; track cleanup separately. Reserve prose for judgment; say why no check works. A missed written rule is a repeat: escalate enforcement in the same change per [findings](../anchorloop/playbooks/findings.md).

## Hold the Size

Pair each added sentence with a merge or deletion in the same file, so it ends no longer than it began. A repeated fact keeps one authoritative statement; the rest become pointers or go. Keep each `SKILL.md` under 300 lines: move reference into `references/` or a playbook.

## Craft Levers

- **No-op test**: read each sentence alone and delete the ones that do not change behavior relative to the model's default.
- **Information hierarchy**: ordered actions are steps, co-located rules are reference, templates and deep catalogs sit behind explicit pointers.
- **Leading words**: anchor behavior with compact pretrained concepts (*tight*, *red*, *tracer*) instead of spelled-out explanations.
- **Description as hook**: write the situation, in the user's own words, that should send a run here, assertively, because models under-trigger; at most 300 characters, since every session carries it.
- **Completion criteria**: make each checkable, and demanding enough to drive thorough legwork.
- **Explain why, steer positively**: state the target with its consequence, because a prohibition names the unwanted pattern; keep a negation, capital or absolute only as a red line an observed failure earned, stated once.
- **Pin derived copies**: record the upstream path and revision beside the credit of anything derived from another source.

## Playbooks

- [apply-friction](playbooks/apply-friction.md): instruction, check, script or manual-work friction.
- [author-skill](playbooks/author-skill.md): creating or editing a skill, playbook, or instruction file directly.
- [bootstrap](playbooks/bootstrap.md): building or overhauling a project's agent system from investigation runs.
- [write-guard](playbooks/write-guard.md): refusing a costly, repeated or bypassing command in one project.

---

Placement and mechanism adapted from [google-research/harness2](https://github.com/google-research/harness2) (Apache-2.0), revision `1cfe254`, `harness2/core/prompts.py`.
