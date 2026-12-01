# Seams

`coordinating` runs the same procedure under any host. It leaves six places open, called seams, where a host or a project decides who, where, or how. Each seam below says what its mechanism must do; an unbound seam takes its default.

A host checks the procedure it binds by the `coordination-contract` value in the skill's frontmatter `metadata`: it lists the contract versions the skill implements. The version rises only when a host written for the earlier one would go wrong; a skill that still serves older hosts lists both, as `"1 2"`.

## Binding

The session's instructions and the project's instructions each hold at most one `## Seam bindings` block, the same block [integrating's seams](../../integrating/references/seams.md) read. Each line binds one seam to a mechanism; a seam the block leaves out keeps its default, and a line naming another skill's seam is that skill's:

    ## Seam bindings
    - Plan record: <where the plan lives and which field holds each part of a task>
    - Dispatch: <how a child starts on its role and brief, where a parallel writer's checkout lives, how a child is tied to its task>
    - Result route: <how a child's report and questions come back, and how an answer reaches it>
    - Approval: <who decides user-owned questions and authorizes outward steps, and how their words reach a brief>
    - Capacity: <how many children run at once and what each task weighs>
    - Escalation route: <where blocked, milestone, and out-of-scope work go>

`Approval` and `Escalation route` are the seams `integrating` names: one line binds both skills, because the party who authorizes a merge also decides the plan's questions, and both skills report blocks to the same place. Read the block before the first step. When both hold a block, the session's line wins per seam. A binding whose mechanism the session cannot reach is a blocker: report it through the Escalation route, because the default would silently move a decision to a party the host did not choose. When the Escalation route itself cannot be reached, say the blocker to the user.

## The seams

| Seam | Decides | Default when unbound |
|---|---|---|
| Plan record | Where the plan lives, and the field for each part of a task (outcome, owner, dependencies, anchor, checkpoint, graph, wait). | The session's `todo` list, one todo per task: the outcome as `subject`, `owner`, `blockedBy`, `anchor`, the graph in `graph` (else `metadata.graph`), the checkpoint in `metadata.checkpoint`, a wait in `metadata.waitsOn` or `metadata.until`. |
| Dispatch | How a child starts on its role and brief, where a parallel writer's isolated checkout lives, and how a child is tied to its task. | The session's subagent tool, one child per task, its name as the task's owner. A parallel writer gets `git worktree add` under the worktree root the session's instructions name, else a sibling directory `<repo>-<branch>` of the git root. |
| Result route | How a child's final report and its questions come back, and how an answer or follow-up reaches it. | The subagent tool's result message. A child that needs a decision ends with the question as its report; the answer goes to a fresh child with the original brief and the answer, as anchorloop's Delegation says. |
| Approval | Who decides user-owned questions and authorizes outward steps (merge, deploy, publish), and how their words reach a brief. | The user, asked with the question tool; the reply is quoted verbatim in each brief it covers. |
| Capacity | How many children run at once, and what each task weighs against that budget. | Four children at once, each task weighing one. |
| Escalation route | Where `blocked`, a milestone, and work outside the coordinator's scope go. | The session says it in its reply to the user. |
