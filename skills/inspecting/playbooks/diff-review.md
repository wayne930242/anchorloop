# Diff review

**You own a separate verdict on each axis, measured from a fixed point.**

## Establish the evidence boundary

1. Take the fixed point the user supplied, else the configured upstream or merge target; ask only when competing bases would change the diff materially.
2. From its merge-base with `HEAD`, capture the committed range, the commit list, `git diff HEAD`, and `git status --short`, and read relevant untracked files. Stop with insufficient evidence when the ref is invalid or the change set is empty.
3. Find the governing spec: a user-supplied artifact, an issue or change reference in commits, branch-matching `docs/specs/` material, then the confirmed conversation; else report "no spec available".
4. Find the repository standards, project instructions, ADRs, and architectural precedent.

## Review independently

Keep the axes separate even when evaluated in one session.

### Standards

Find each documented-standard violation and cite its source. Tool-enforced style is left to the tool; a design smell is a judgment call, with project precedent first.

### Spec

Map each requirement to the diff and report missing or partial behavior, behavior outside the approved scope, behavior implemented incorrectly, and missing evidence for a claimed result, each pointing to its requirement. With no spec, mark this axis insufficient evidence instead of reconstructing intent from the implementation.

### Beyond the diff

Check serialized shapes and their other-language readers, flags, timing, teardown, and pinned dependency source. Separate confirmed risks from cleared risks. Name each finding's class as a slug, reusing one `git log --format='%(trailers:key=Finding-class,valueonly)'` already lists. Search `git log --grep='Finding-class: <slug>'` and the touched files' `git log -- <path>`; when they, the brief, or a ticket show the class found before, mark it `repeat: <earlier finding or commit>`, and rate a repeat fixed without a class check that fails on each recorded instance P1.

Run failed load-bearing scenarios on the base too. Report base failures separately; block only when the diff copies or newly reaches them. Test new behavior on the diff and judge performance by the [benchmark checklist](../../coding/references/benchmark-checklist.md).

**Reply:** separate `Standards` and `Spec` verdicts with file/hunk evidence, and a finding count and worst issue within each axis, never one combined score, because success on one axis cannot mask failure on the other.

---

Adapted from [mattpocock/skills](https://github.com/mattpocock/skills) `code-review` (MIT License, Copyright (c) 2026 Matt Pocock).
