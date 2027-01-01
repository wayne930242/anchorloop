---
name: writing
description: Use when writing or revising documentation, a README, an article, a PR description, or prose in general, tightening existing text, or cleaning up code comments.
---

# Writing

Run the loop in [../anchorloop/SKILL.md](../anchorloop/SKILL.md). As the todo's `review` verdict, hand the text to a fresh `reader` subagent (any fresh subagent where the host has none) and check it can say what the text asks of its reader. For branch-bound edits, add the project's docs check or relevant test command.

Short declarative sentences, written whole: articles and verbs kept, arrows and abbreviations spelled out, and every item the playbook's `Reply:` line names present, because compression moves the decoding work to the reader. Each claim carries its evidence or reads as an estimate, and says something about this project: cut a sentence that would fit unchanged in another project, and name the mechanism or a number in place of a feeling. Use the word a developer would say aloud, give a coined name its meaning at first use, and point each pronoun at one obvious referent, repeating the noun when unsure. Open with the point and stop when it is made; attribute a "studies show" or leave it out.

## Playbooks

- [draft](playbooks/draft.md): a new document.
- [tighten](playbooks/tighten.md): revising or shortening existing text.
- [comments](playbooks/comments.md): removing or rewriting code comments.

A pull request description gives the reviewer the reasons the diff lacks: why, in one to three sentences; what it leaves out; what it could break and why that is safe; the anchor command with what it observed, and what stays `unknown`. Link logs and tables. A commit body adds what the subject cannot hold.

---

The pull request description is adapted from [pstack](https://github.com/backnotprop/pstack) by Lauren Tan (MIT License), revision `c742dd6` of [cursor/plugins](https://github.com/cursor/plugins/tree/main/pstack).
