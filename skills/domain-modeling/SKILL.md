---
name: domain-modeling
description: Use when project terminology or domain boundaries need refinement.
---

# Domain Modeling

Actively reconcile the user's language, the project's glossary, and code. Return
confirmed terms and decisions to the caller's artifact, or in the reply when
there is none.

## Discipline

1. Read the applicable `CONTEXT.md`; follow `CONTEXT-MAP.md` when the repository
   has multiple domain contexts.
2. Surface conflicts between the user's term, glossary definition, and code.
   Sharpen vague or overloaded terms into one canonical meaning.
3. Stress-test relationships and boundaries with concrete edge-case scenarios.
4. Check asserted behavior against code. Let the user decide when current code
   and intended domain truth disagree.
5. Record a confirmed term at once in `CONTEXT.md`: `**Invoice**:` with one or
   two sentences on what it is, then `_Avoid_:` with the words it replaces. Only
   terms of this context, free of implementation detail. With several contexts,
   `CONTEXT-MAP.md` lists each `CONTEXT.md`, what it owns, and how they relate.
6. Offer an ADR (`docs/adr/0001-slug.md`: a title, then one to three sentences
   with the context, the decision and why) only for a decision that is hard to
   reverse, surprising without context, and the result of a real trade-off.

## Carry the model into code

- Use the confirmed ubiquitous language in identifiers, tests, errors, and
  public contracts within its bounded context.
- Keep domain invariants in the domain model. UI, transport, persistence, and
  orchestration layers call the model instead of reimplementing its rules.
- Translate external schemas, persistence records, and another context's
  vocabulary at explicit adapter seams; do not let them become the internal
  domain model by accident.

Domain modeling is complete when language, boundaries, invariants,
adapters, code, and tests express the same confirmed model.

---

Adapted from [mattpocock/skills](https://github.com/mattpocock/skills)
`domain-modeling` (MIT License, Copyright (c) 2026 Matt Pocock).
