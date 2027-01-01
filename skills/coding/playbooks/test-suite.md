# Test suite

**You own what the suite costs and when it runs.** The suite is the smallest set in which every behavior that matters has a test that fails when it breaks ([testing](testing.md) writes one); coverage is neither a target nor a gate.

## Run

1. **Hold up only what cannot be taken back.** Fast iteration is safe because each release is small and quickly undone. How far a fault would spread and whether it can be reversed decide what a change waits for; the size of the diff does not. What a rollback or a switch undoes ships after the gates in step 2. What nothing undoes, such as a dropped column, a payment, or a message to customers, is split first: ship the code that stops using the column, and drop it in a later release. What cannot be split is proven once before the deploy, on a copy of the data or a test account, whatever the version number.
   Aim for under ten minutes of tests between a finished change and its merge or deploy. Above that, ship this release and propose a separate task to run them in parallel or trim them by step 6. Small fixes that are ready or minutes away go out together; a large change goes out alone, so that a fault is easy to find and undo.
2. **Match the run to the moment.** A result still holds while nothing it depends on has changed; reuse it.

   | When | What runs | A failure stops |
   |---|---|---|
   | A change, after its last edit | The affected tests, as `coding`'s Anchor picks them, minus the large and scheduled ones; a large test you add or edit runs once by itself | This change |
   | A merge train or a patch release | The project's gates without the large tests, once, on the final tree | The train's merge, or the deploy |
   | A minor or major release | The large tests as well: whole journeys, several machines, a shared environment, long runs | That release |
   | On a schedule | Slow tests that rarely find a fault, exhaustive searches, rare configurations | Nothing; it opens a ticket with an owner |

   The project's rules name the large tests; until they do, the kinds in the table count as large. Where commits bump the version automatically and most releases come out as minor, the rules also say which releases run them; until they do, every minor release does, and the reply proposes a rule once. They also list the scheduled tests with their schedule and owner; the user confirms that list, not each test. The ticket names the change that caused the failure, when known.
3. **Let the release finish the proof.** After a deploy, check on the target the journeys the change touches and the errors it reports. On a fault, go to [rollback](../../deploying/playbooks/rollback.md) before looking for the cause; where the old version cannot run on the new data, switch the feature off or fix forward. Where the project can switch a feature off, ship it off, and try it on the target for a test account first. A fault that got through earns one test, at the lowest layer that would have caught it.
4. **Keep the gate boring.** On a train, `Full gates` says which flakes to rerun. A test that passes and fails on the same tree leaves the gate with an owner and an end date, and keeps running on the schedule; name it in the reply. By that date it is fixed, moved to a lower layer, or removed by step 5. When it guards permissions, money, tenant isolation, or a migration, trace it through [bug-fix](bug-fix.md) first: the flake may be the fault itself.

## Remove

5. **Name the proof that remains.** For each test to delete, merge, or move down, name the test that still guards the behavior, plant the fault, and watch that test fail. Shared lines are no proof, since two tests can run the same code and check different results; nor is age or a clean record. A behavior the product no longer has takes its tests with it. Without proof, the test stays, above all for permissions, money, tenant isolation, and migrations.
6. **Start with what costs most.** Rank by run time times runs, plus false alarms; make the test cheaper or move it down, else propose it for the scheduled list, then delete doubles. Do it in its own commit, and report time before and after.

**Reply:** the tests removed with the proof that remains, and the time the suite gained or lost.
