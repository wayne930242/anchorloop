# Witnessed runs

A branch-bound todo closes only on runs the closing session made itself, because the todo ledger and the close guard match each run to its anchor and its commit by the exact command; a worker's report or a run on another tree is a claim, not evidence.

## Anchor format

- Put each plain check command in its own code span, with arguments (e.g. `npm test`) or an explicit path (e.g. `./check.sh`).
- Set the commands before binding; they stay fixed, except an existing prose-only anchor may gain commands once.
- Put reviews, visual checks, and other non-command verdicts in separate unbound todos.

## The run

- Commit the change first, then run each anchor command in full yourself with `bash` or `MonitorCreate` on that clean branch head, and record the passing evidence with its SHA. Green runs on an ancestor trim only the checks beyond the anchor, never the anchor's own run.
- Run each command alone, optionally with one leading `cd <worktree> &&` and trailing redirections; pipes, chains, environment prefixes, expansions, and wrappers hide the exit code or change what ran, so they stay out of the call.
- Start with no staged, modified, or untracked files and keep the head and tracked files unchanged through exit 0.
