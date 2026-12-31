# Testing

**You own what the tests prove and what they cost.** Run it beside the task's playbook when a change adds, edits, or removes tests, and alone when a suite is slow, brittle, or doubled. The suite is the smallest set in which every behavior that matters has a test that fails when it breaks. Coverage and mutation scores show where to look; neither is a target or a gate.

## Write

1. **Look for the proof first.** Search for a test that already covers the behavior and extend it: a new row when the same rule meets an input that could fail differently, a new case for a distinct rule or outcome; an equivalent input needs neither. Add no test where a type, a lint rule, or a database constraint already rejects the fault, nor for framework behavior, a constant, or a plain pass-through.
2. **Pick the lowest layer that can catch the fault.**

   | The fault lives in | Test it with |
   |---|---|
   | A rule, calculation, or state change | The function or module, in one process |
   | A route and its permission check | The endpoint in one process, with one allowed and one refused caller |
   | A query, migration, or serialization | The real engine and schema on this machine |
   | The agreement between two services | A contract each side checks alone |
   | What a person sees or does on a screen | The component through its props, events, and rendered output |
   | The wiring of a whole journey | One end-to-end test per critical journey, its variations tested lower down |

   Speed and stability come from what a test touches: prefer one process, then one machine, and give a test the network, a sleep, or a shared environment only when the fault needs it.
3. **Assert the result, through the public entry.** Check returned values, stored state, output, and messages that leave the system. Use real collaborators where they are fast and deterministic, and a double only at a boundary that is slow, random, or outside the system; assert a call only when the call is itself the result, such as a sent payment. When a test breaks though the behavior held, rewrite it to assert the result, then remove the old one by step 9.
4. **Show that it can fail.** Each new test is red once for the stated reason: before the fix or feature, or, when the code already exists, by breaking the behavior once and restoring it. Rewrite or drop a test that stays green.

## Run

5. **Hold up only what cannot be taken back.** Fast iteration is safe because each release is small and quickly undone. How far a fault would spread and whether it can be reversed decide what a change waits for; the size of the diff does not. What a rollback or a switch undoes ships after the gates in step 6. What nothing undoes, such as a dropped column, a payment, or a message to customers, is split first: ship the code that stops using the column, and drop it in a later release. What cannot be split is proven once before the deploy, on a copy of the data or a test account, whatever the version number.
   Aim for under ten minutes of tests between a finished change and its merge or deploy. Above that, ship this release and propose a separate task to run them in parallel or trim them by step 10. Small fixes that are ready or minutes away go out together; a large change goes out alone, so that a fault is easy to find and undo.
6. **Match the run to the moment.** A result still holds while nothing it depends on has changed; reuse it.

   | When | What runs | A failure stops |
   |---|---|---|
   | A change, after its last edit | The affected tests, as `coding`'s Anchor picks them, minus the large and scheduled ones; a large test you add or edit runs once by itself | This change |
   | A merge train or a patch release | The project's gates without the large tests, once, on the final tree | The train's merge, or the deploy |
   | A minor or major release | The large tests as well: whole journeys, several machines, a shared environment, long runs | That release |
   | On a schedule | Slow tests that rarely find a fault, exhaustive searches, rare configurations | Nothing; it opens a ticket with an owner |

   The project's rules name the large tests; until they do, the kinds in the table count as large. Where commits bump the version automatically and most releases come out as minor, the rules also say which releases run them; until they do, every minor release does, and the reply proposes a rule once. They also list the scheduled tests with their schedule and owner; the user confirms that list, not each test. The ticket names the change that caused the failure, when known.
7. **Let the release finish the proof.** After a deploy, check on the target the journeys the change touches and the errors it reports. On a fault, go to [rollback](../../deploying/playbooks/rollback.md) before looking for the cause; where the old version cannot run on the new data, switch the feature off or fix forward. Where the project can switch a feature off, ship it off, and try it on the target for a test account first. A fault that got through earns one test, at the lowest layer that would have caught it.
8. **Keep the gate boring.** On a train, `Full gates` says which flakes to rerun. A test that passes and fails on the same tree leaves the gate with an owner and an end date, and keeps running on the schedule; name it in the reply. By that date it is fixed, moved to a lower layer, or removed by step 9. When it guards permissions, money, tenant isolation, or a migration, trace it through [bug-fix](bug-fix.md) first: the flake may be the fault itself.

## Remove

9. **Name the proof that remains.** For each test to delete, merge, or move down, name the test that still guards the behavior, plant the fault, and watch that test fail. Shared lines are no proof, since two tests can run the same code and check different results; nor is age or a clean record. A behavior the product no longer has takes its tests with it. Without proof, the test stays, above all for permissions, money, tenant isolation, and migrations.
10. **Start with what costs most.** Rank by run time times runs, plus false alarms; make the test cheaper or move it down, else propose it for the scheduled list, then delete doubles. Do it in its own commit, and report time before and after.

**Reply:** the behaviors proven and at which layer, the fault that turned each new test red, the tests removed with the proof that remains, and the time the suite gained or lost.
