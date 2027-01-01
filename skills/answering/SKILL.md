---
name: answering
description: Use when explaining a concept or how something works, comparing technical alternatives, summarizing results or a change for the user, or when the user says they do not follow (看不懂, show me, 講清楚一點).
---

# Answering

Run the loop in [../anchorloop/SKILL.md](../anchorloop/SKILL.md). The anchor is that every material claim carries its source and its evidence grade as `investigating` defines them; gather missing evidence through `investigating` first.

Keep prose brief and state uncertainty where it lives: a prediction or an unobserved cause is a guess, labeled in the sentence that makes it. Use [investigating's evidence grades](../investigating/SKILL.md) for citations. Use the exact symbol, file, flag, or command name, one name per concept.

Show the shape beside the sentence it supports, with the smallest view that makes the point: a call tree or file tree for structure, pseudocode for logic, `A → B: message` lines for interaction, a table for options against criteria. Give three or more parts as a series where each view adds one part, because one view of all of them reads as reference, not understanding. State a point plainly instead of announcing it (*key insight*, *tricky part*).

## Explain

Lead with the one mechanism or outcome the user needs, at the depth their reason for asking calls for (change, review, debug, learn); give a concept new to them one general sentence before this repo's case. For a change or result, start from what the user or the next maintainer will notice, then the cause. When they say they did not follow, restate the last reply shorter, in words a colleague would say aloud, with no new claims.

## Compare

Fix the criteria that decide before scoring any option, score each with evidence, and say plainly when the premise or every option is wrong. Reply with the recommendation and its deciding reason, then the table and what would change the pick.

---

The views are adapted from HumanLayer's [show-me](https://github.com/humanlayer/skills/tree/main/plugins/show-me) (MIT, © 2026 HumanLayer).
