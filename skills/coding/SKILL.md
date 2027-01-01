---
name: coding
description: Use when changing code or its tests, such as fixing a bug, changing behavior, refactoring, improving performance, or prototyping a design question, when deciding what to test or trimming a slow or brittle test suite, and when designing or checking a status lifecycle, state machine, or workflow.
---

# Coding

Run the loop in [../anchorloop/SKILL.md](../anchorloop/SKILL.md) with one of the playbooks below. **Before a screen:** for a new screen or a change to a layout, visual direction, or visible flow, require the person's `visual` pass and the accepted frames' path before the first edit; otherwise return to `visual-designing`. Return to the goal line when user intent or observable behavior changes, and name in the reply any behavior the requirement leaves open.

## Write the code

**Find its home.** Read the nearest code that already does something like this, with its callers and tests, and extend the module that owns the rule or the data. Then find every place the change must reach:

- Changing what exists: its callers, tests, fixtures, config and exports.
- Adding an option, type, route or operator: take the existing one most like it and search for where it is declared, validated, registered, documented and tested. Add the new one where it needs the same. When the name is a common word, search its quoted or qualified form.
- Once the code is in, trace it one time from where the program starts, or from a library's public export. Code that nothing installs or calls passes its own tests and does nothing.

**Take the first option that fully works:** leave it out and say so, when nobody asked for it; what this codebase has, used as the code around it does; the standard library or the platform; an installed dependency; the least new code a reader gets at a glance.

**Shape what is new so that it is cheap to change and to test:**

- One rule, one place. Where the change would copy a rule, move it to where both callers reach it.
- A small interface over much behavior: callers pass what they have and learn nothing of order, storage or wire format. A layer whose deletion loses nothing goes.
- Decisions are functions from input to result; the clock, network, disk and randomness are passed in at the edge. When a test would mock your own code, change the shape, not the test.
- Room for the next change comes from that shape, not from options.

**Keep the tests few and plain.** One test proves one behavior: it goes in through the public entry, reads like the sentence it proves, and fails when that behavior breaks. Extend a test that is there before adding one. In new code a long setup says the shape is wrong: fix the shape. In old code it is a follow-up.

Every part the task needs is finished, and validation of untrusted input, error handling that prevents data loss, security and accessibility stay whole.

## Anchor

The check's commands name the test files covering the changed files and visible behavior (`pytest -q tests/test_parser.py`) and the project's fast or light checks (`Light checks` on a merge train), else CI's package-wide type check and lint. For shared code or changed exports, take the consumers' tests from the project's affected-test command or the import graph (`vitest related`), and run the repository's ratchets, config sweeps, and changelog checks; an answer of "everything" belongs to the release or train.

The project's gates run once per release or train, on the final tree of all its changes, with the large tests only for a minor or major release; a large test you add or edit runs once by itself. A CI run is a gate run: push when the batch is ready, and open a PR only for a reviewer or a project rule that needs it.

When the project has no runnable way to drive the surface, building one (launch from an empty state, drive, evidence, cleanup) is the first change, and the reply lists each setup step a stand-in environment did that the target will not. When one change carries several fixes, each has a test case that only it turns green.

## Review

A change to authorization or permission data, a migration, a shared contract or security starts from [written premises](references/review-premises.md), set down before the first edit and carried in the reviewer's brief. What a rollback cannot undo (a dropped column, a payment, a message to customers) is split first, or proven once before the deploy when it cannot be: [test-suite](playbooks/test-suite.md) step 1.

## Spec first

When the user asks for a spec, or a user-owned trade-off, material ambiguity, or cross-component coordination blocks the design, follow [MINI-SDD.md](MINI-SDD.md) before any production edit.

## Playbooks

- [bug-fix](playbooks/bug-fix.md): broken, failing, slow-for-a-reason, or intermittent behavior.
- [feature](playbooks/feature.md): new or changed behavior, or an interface that crosses a module.
- [refactoring](playbooks/refactoring.md): structure changes, behavior does not.
- [perf](playbooks/perf.md): a measured slowness to improve against a baseline.
- [prototype](playbooks/prototype.md): disposable code that settles a design or behavior question.
- [registered-flow](playbooks/registered-flow.md), beside the task's playbook: a change to the transitions of a record with a status or stage (order, request, ticket, job).
- [state-model](playbooks/state-model.md): a design that hinges on interleavings, or a flow with recurring bugs; offer TLA+ with its price (two to three times the change's tokens) and ask before running it.
- [testing](playbooks/testing.md), beside the task's playbook when a change adds or edits tests: what deserves a test, at which layer, and how it proves something.
- [test-suite](playbooks/test-suite.md): a slow, brittle, or doubled suite, a flaky gate, a test to remove, or which tests a release runs.
- [property-check](playbooks/property-check.md), beside the task's playbook: parsers, serializers, data-leak boundaries, and clock or shared-slot logic.

---

"Write the code" adapted from [Ponytail](https://github.com/DietrichGebert/ponytail) by Dietrich Gebert (MIT License), revision `c018488`, and [mattpocock/skills](https://github.com/mattpocock/skills) `codebase-design` (MIT License, Copyright (c) 2026 Matt Pocock), revision `558baad`.
