# Review premises

For a change to authorization or permission data, a migration, a shared contract, or security.

1. Before the first edit, write three to five premises: where its results land, what names may contain, how paths are spelled, what a second run or a crash halfway leaves behind.
2. Execute the load-bearing premise against the real code, and look for readers a symbol grep cannot see: JSON an API returns, a database column, a wire format, another language reading the same bytes, a feature flag.
3. The reviewer's brief carries the premises and asks it to test each against the code, sweep each finding's class across the change, and report every issue it can prove in one pass. Repros run in a disposable worktree copy, never in the reviewed checkout.
