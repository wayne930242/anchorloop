# Progressive verification

**You own coverage when the plan explicitly asks for broad search and independent attempts to disprove each finding.**

1. Use `fan-out/fan-in` on one pinned revision.
   List every search slice up front, including those expected to find nothing.
   Give each slice a finder todo and block the join on all of them (`blockedBy`).
   For three or more near-identical units, take one through brief, report and check before dispatching the rest.
   Respect host capacity and pairing rules throughout; keep any required worker/reviewer pair intact.
2. Have each finder cite its search and return concrete claims with locations and conditions, or an explicit empty list.
   As each slice passes its own check, run the helper below and compare `ready` with existing assignments.
   For each new key, add one examination todo blocked only by the supplying slice, and add that todo to the join's dependencies.
   Start it within capacity, even while unrelated finders run.
3. Give a fresh checker the claim, scope, revision and evidence, and ask for the smallest reproducer or counterexample.
   A witnessed counterexample completes the examination as `refuted`; reproducing the issue yields `confirmed`.
   Neither approves the change.
   Record the actual runs and verdicts on their own todos under the host's evidence rules.
   Escalate failures, cancellations and inconclusive evidence with dependents blocked.
4. At the join reconcile the inventory and every attempt against the plan and native evidence.
   Report gaps as incomplete and route confirmed findings through normal triage.
   Keep the original joined-tree check, independent review, approvals and final gate.
   A report grants no authority and witnesses no run.

## Replay a task snapshot

From `skills/coordinating`, try the [CSV example](../references/verification.json) with the [Node helper](../scripts/verify.mjs):

```sh
node scripts/verify.mjs < references/verification.json
```

Two finders cite the same quoted-field bug.
`ready` lists `quoted` once and `empty` once while `csv-export` is still pending.
To try a counterexample, append this attempt to a scratch copy and rerun on that copy:

```json
{"id":"run-15","by":"parser-test","revision":"43d1de0","check":"quoted","status":"refuted","evidence":"todo:15/log#one-column"}
```

Only `empty` remains ready; the missing export scan still appears in `gaps`.

For real work, supply just this task's current JSON on stdin, in attempt order.
The helper reads no sessions and prints advice only; invalid input exits 2.

- Fix `revision` and the full `sources` inventory before the first run; start a new snapshot on a new revision.
- In `attempts`, give each execution its immutable `id`, actual worker identity `by`, `revision`, `status` and an `evidence` reference (optional while `running`).
  Update a running row in place; append retries with fresh IDs.
  Identical replays count once.
- A `source` is `done` with `findings` (use `[]` for none).
  Exact `scope` and `claim` pairs share one check across keys, retaining every reporting attempt.
  Reusing a key for a different pair is an error.
- A `check` names a reported key; use a checker outside the finder pool.
  Either kind of attempt can be `running`, `failed`, `cancelled` or `unknown`.
  The latest attempt governs, except conflicting conclusions stay `unknown`.
  A finding without a completed examination is `unverified`; `ready` lists only first attempts.
- Supply measured wall time as `elapsedMs` and per-attempt active `workMs`, `waitMs` and existing spend estimate `usd` when known.
  Omit unknown numbers.
  `known` sums unique attempts, including retries, across parallel work; a nonempty `missing` list means the total is unknown.
  References add no cost.

**Reply:** coverage by source, findings with evidence on both sides, gaps and next owners, elapsed time, cumulative work, waits and estimated spend with missing inputs.
