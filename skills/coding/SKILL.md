---
name: coding
description: Use when changing code or its tests, such as fixing a bug, changing behavior, refactoring, improving performance, or prototyping a design question, when deciding what to test or trimming a slow or brittle test suite, and when designing or checking a status lifecycle, state machine, or workflow.
---

# Coding

Run the loop in [../anchorloop/SKILL.md](../anchorloop/SKILL.md) with one of the playbooks below. **Before a screen:** for a new screen or a change to a layout, visual direction, or visible flow, require the person's `visual` pass and the accepted frames' path before the first edit; otherwise return to `visual-designing`. Return to the goal line when user intent or observable behavior changes, and name in the reply any behavior the requirement leaves open.

## Anchor

The check's commands name the test files covering the changed files and visible behavior (`pytest -q tests/test_parser.py`) and the project's fast or light checks (`Light checks` on a merge train), else CI's package-wide type check and lint. The project's gates run once per release or train, on the final tree of all its changes, in that todo, with the large tests only for a minor or major release. A CI run counts as one: push when the batch is ready, and open a PR only for a reviewer or a project rule that needs it. Leave large tests out of a change's check, except one you add or edit, which runs once by itself. For shared code or changed exports, take the consumers' tests from the project's affected-test command or the import graph (`vitest related`), and run the repository's ratchets, config sweeps, and changelog checks; an answer of "everything" belongs to the release or train.

When the project has no runnable way to drive the surface, building one (launch from an empty state, drive, evidence, cleanup) is the first change, and the reply lists each setup step a stand-in environment did that the target will not. When one change carries several fixes, give each fix a test case only it turns green, and check that reverting that fix alone turns its case red.

## Review

A change the loop sends to review (authorization or permission data, a migration, a shared contract, security) writes three to five premises before the first edit: where its results land, what names may contain, how paths are spelled, what a second run or a crash halfway leaves behind. Execute the load-bearing premise against the real code, and look for readers a symbol grep cannot see: JSON an API returns, a database column, a wire format, another language reading the same bytes, a feature flag. The reviewer's brief carries the premises and asks it to test each against the code, sweep each finding's class across the change, and report every issue it can prove in one pass. Repros run in a disposable worktree copy, never in the reviewed checkout.

## Spec first

When the user asks for a spec, or a user-owned trade-off, material ambiguity, or cross-component coordination blocks the design, follow [MINI-SDD.md](MINI-SDD.md) before any production edit.

## Playbooks

- [bug-fix](playbooks/bug-fix.md): broken, failing, slow-for-a-reason, or intermittent behavior.
- [feature](playbooks/feature.md): new or changed behavior, or an interface that crosses a module.
- [refactoring](playbooks/refactoring.md): structure changes, behavior does not.
- [perf](playbooks/perf.md): a measured slowness to improve against a baseline.
- [prototype](playbooks/prototype.md): disposable code that settles a design or behavior question.
- [registered-flow](playbooks/registered-flow.md), beside the task's playbook: a change to the transitions of a record with a status or stage (order, request, ticket, job), registered in one definition that tests and a chart derive from.
- [state-model](playbooks/state-model.md): for designs that hinge on interleavings or flows with recurring bugs, offer TLA+ at the design checkpoint (two to three times the change's tokens). Ask before running; report the offer if unattended. Turn modeled bug paths into red tests. Use `bug-fix` for one interleaving and `property-check` for many under agreed rules.
- [testing](playbooks/testing.md), beside the task's playbook when a change adds, edits, or removes tests, or alone to trim a slow, brittle, or doubled suite: what deserves a test, at which layer, when it runs, and how one is removed.
- [property-check](playbooks/property-check.md), beside the task's playbook: parsers, serializers, data-leak boundaries, and clock or shared-slot logic, checked over generated inputs or a seeded simulation.

## References

- [Benchmark checklist](references/benchmark-checklist.md): the measurement checks `perf` runs before reporting a number.
- [Design red flags](references/design-red-flags.md): the shape screen `feature` runs on a new interface.
