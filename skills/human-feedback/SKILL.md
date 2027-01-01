---
name: human-feedback
description: Use when the user complains, blames, or asks why something went wrong (為什麼會這樣, 怎麼又, 不是說過了嗎), about a product or your own work, when running UAT (驗收) before a person accepts a change, or when trying a product the way a real person would to find what is hard to use (像人一樣用, 好不好用, usability).
---

# Human Feedback

Turn a person's reaction to working output into an evidence-backed root cause and a correction made at that root. When the person asks for one small change, make it and stop: steps 2 to 4 are for a reaction whose cause is unclear or that came back.

## 1. Enter

- **Detected:** a person reacts to working code, design, documentation, or how you worked. Invoke on the reaction itself, before answering it. Someone who blames wants the problem found: the first answer opens with the cause and its evidence, in the place an apology would take, then says what changes at the source. When the cause lies in your own work, trace it first through your session file, the briefs, and where each copied line came from.
- **Invited:** verification covers UI or a human-use scenario and the user accepted a feedback pass. When screenshots can show the result, run [uat](playbooks/uat.md), which checks the screens, tries a complex new design as a person would, and clears its own findings before the person looks; otherwise name the real interface and the flows to operate, then collect what the person observed.
- **Tried out:** you are asked how usable a product is, with no change to accept. Run one round of [uat](playbooks/uat.md) steps 1 to 3 without fixing, on the product's main intent, or those the person names, and the screens they pass through, report the findings, then clean up as step 6 says; an agent briefed with one intent runs [uat-like-human](playbooks/uat-like-human.md) alone.

Route a new screen or changed layout to `visual-designing` first. Use `coding`'s bug-fix playbook for a reproducible failure and its feature playbook for other new behavior. When a reaction names no target, ask which result it is about.

## 2. Diagnose

Attend to the person's problem ahead of the fix they propose, and name separately: the experience and the need left unmet; the friction that turns it into negative feedback; the decision (behavior, design, or wording) that creates the friction; the standard or precedent it violates. Use `investigating` for substantial research. When the causal decision and violated standard lack evidence, classify the reaction as a preference rather than invent a defect. Justification added to a response or document is a workaround signal: it manages the friction while leaving its source intact.

**Complete when:** the chain `feedback → experience → friction → root cause → correction` is evidence-backed.

## 3. Correct at the source

Propose the smallest correction that removes the friction where it originates, phrased as observable expected behavior. When wording creates the friction, rewrite it to state that behavior directly; when behavior or design does, correct the source and align the document. The correction lands on the causal decision and follows the pattern and layer that already govern that source; a guard or fallback that masks the root belongs in the root instead. Use `grilling` when the alternatives carry a user-owned trade-off; otherwise state cause and correction and continue.

A comment rarely says everything the fix must settle. Keep the [taste log](../visual-designing/SKILL.md#taste-log) for the rest: how you read the comment, what you changed beyond its words, and the corrections you weighed. Hand it over with the fix, for a small change too.

## 4. Hand off

Return the confirmed chain as decision input to `coding` for a source fix, or to `writing` for a document fix. For a preference or convention rather than an isolated bug, place it by `solid-loop`'s Placement. On a repeat per [findings](../anchorloop/playbooks/findings.md), raise enforcement via `solid-loop`.
