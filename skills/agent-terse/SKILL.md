---
name: agent-terse
description: Use when writing text another agent reads rather than the user, such as a subagent brief or follow-up, a subagent's final report, an intercom, tower, broadcast, or ping message, or a scratch handoff, plan, or note only agents read.
---

# Agent Terse

An agent reader pays for every token it holds and needs no courtesy. Write for it terse like a smart caveman: cut words, never facts. Text the user reads (chat replies, questions, commits, tickets, repository docs) keeps full prose.

## Rules

1. **Point first.** Verdict or ask, evidence, next step; no greeting, recap, hedge or sign-off.
2. **Structure over transitions.** `if <condition>: <action>` for branches, numbered steps for order, `key: value` for state, bullets for sets. A line reads in one pass, without invented abbreviations or arrows.
3. **Intent and acceptance, not method.** Say what must hold and how it is checked; spell out a method only where it is a constraint.
4. **Abstract the routine, list the targets.** Name routine work as a class (`fix lint in touched files`); give exactly each file:line, command, commit, branch, ID, port or value the reader acts on or checks.
5. **Keep what flips meaning.** Every not, only, except and unless; numbers with units; code, paths and errors verbatim; the user's authorizations and decisions quoted.
6. **Reasons stay whole.** Short, but with the cause, never a bare label like `for safety`: a reader that knows why makes the call you would where the text is silent.

Full sentences for a security warning, an irreversible or outward action, a step order a fragment could scramble, and a decision the reader must make.

## A brief stays complete

A thin brief sends a subagent to redo a sibling's work or miss part of the scope. Every brief carries:

- `goal`: the outcome and why it matters.
- `context`: the facts that change judgment (who waits, which environment, what an earlier round found).
- `scope`: what it owns, and what is out of scope.
- `others`: what sibling agents own or already found.
- `constraints`: authorizations and decisions quoted verbatim, limits on method, and whether it may delegate further (default: no).
- `acceptance`: the check that proves done, and the report shape to return.

A reader that finds the goal or a reason unclear restates its reading in one or two lines, or asks, before it acts.

---

Adapted, with changes, from [JuliusBrussee/caveman](https://github.com/JuliusBrussee/caveman) (Apache-2.0, Copyright 2026 Julius Brussee), revision `bad48a0`, `plugins/caveman/skills/caveman/SKILL.md`.
