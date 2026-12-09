---
name: coding
description: Use when changing source code or its tests, such as fixing a bug, adding or changing behavior, refactoring, improving performance, or prototyping a design question, and when designing or checking a status lifecycle, state machine, or workflow.
---

# Coding

Run the loop in [../anchorloop/SKILL.md](../anchorloop/SKILL.md) with one of the playbooks below. Return to the goal line when user intent or observable behavior changes, and name in the reply any behavior the requirement leaves open.

## Anchor

Every command anchor carries the project's fast tree-wide checks: the commands its instructions or project skill name as fast or light checks (`Light checks` in a merge-train project), else its type check and lint as CI runs them, scoped to the package the change sits in. They see what a file-scoped test cannot (an import cycle, a size budget, an unused export) in seconds; one that runs longer than a minute belongs to the checkpoint and is named in the reply.

Use the loop's command format to anchor on what the change touches: a one-line edit anchors on the tests that assert that file; a shared code path or a changed export anchors on its callers' tests and the repository's ratchets, config sweeps, and changelog checks; a behavior users see (config keys, output, notices, flags) anchors on a check of that output. A fix to a shared helper is checked on every consumer, since one left on the old behavior returns as the next bug.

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
- [state-model](playbooks/state-model.md), offered at a design checkpoint and run on the user's yes: when a flow's design turns on how actors' retries, restarts, or timeouts interleave, or fixes, reviews, or new tickets keep turning up bugs in one flow, ask with the question tool whether to check it as a TLA+ model whose bug paths become red tests, at about two to three times the change's tokens; an unattended run lists the offer in its reply. A race one interleaving test can show stays with `bug-fix`; many interleavings on code whose rules are already agreed go to `property-check`.
- [property-check](playbooks/property-check.md), beside the task's playbook: parsers, serializers, data-leak boundaries, and clock or shared-slot logic, checked over generated inputs or a seeded simulation.

## References

- [Benchmark checklist](references/benchmark-checklist.md): the measurement checks `perf` runs before reporting a number.
- [Design red flags](references/design-red-flags.md): the shape screen `feature` runs on a new interface.
