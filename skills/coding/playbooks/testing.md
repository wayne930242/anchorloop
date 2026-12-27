# Testing

**You own what the tests prove and what they cost.** Run it beside the task's playbook when a change adds or edits tests, and alone when a suite is slow, brittle, or doubled. The suite is the smallest set in which every behavior that matters has a test that fails when it breaks. Coverage and mutation scores show where to look; neither is a target or a gate.

## Write

1. **Look for the proof first.** Search for a test that already covers the behavior and extend it: a new row for equivalent inputs, a new case for a distinct rule or outcome. Add no test where a type, a lint rule, or a database constraint already rejects the fault, nor for framework behavior, a constant, or a plain pass-through.
2. **Pick the lowest layer that can catch the fault.** The shape of the suite follows from where the risks are.

   | The fault lives in | Test it with |
   |---|---|
   | A rule, calculation, or state change | The function or module, in one process |
   | A query, migration, or serialization | The real engine and schema on this machine |
   | The agreement between two services | A contract each side checks alone |
   | What a person sees or does on a screen | The component through its props, events, and rendered output |
   | The wiring of a whole journey | One end-to-end test per critical journey, its variations tested lower down |

   Speed and stability come from what a test touches: prefer one process, then one machine, and give a test the network, a sleep, or a shared environment only when the fault needs it.
3. **Assert the result, through the public entry.** Check returned values, stored state, output, and messages that leave the system. Use real collaborators where they are fast and deterministic, and a double only at a boundary that is slow, random, or outside the system; assert a call only when the call is itself the result, such as a sent payment. A refactoring that keeps behavior keeps the tests green.
4. **Show that it can fail.** For a fix, the test is red before it. For a feature, break the behavior once, watch the assertion fail, and restore it. Rewrite or drop a test that stays green.

## Run

5. **Match the run to the moment.** A result still holds while nothing it depends on has changed; reuse it.

   | When | What runs | A failure stops |
   |---|---|---|
   | While editing, and before handoff | The tests the change can affect, fast and reliable ones only | This change |
   | Release or merge train | The full gates, once, on the final tree | The deploy |
   | On a schedule | Slow tests that rarely find a fault, exhaustive searches, large environments | Nothing; it opens a ticket with an owner |

   The project's rules list the scheduled tests with their schedule and owner, and the user approves each move out of the gates. Tests of permissions, money, tenant isolation, and migrations stay in the gates. A scheduled failure names the change that caused it, and that change is fixed or reverted before the next release of the code it touches.
6. **Keep the gate boring.** A test that passes and fails on the same tree leaves the gate with an owner and an end date, and keeps running where it blocks nothing. By that date it is fixed, moved to a lower layer, or removed by step 7. When it guards a behavior step 5 keeps in the gates, it stays until a stable test replaces it.

## Remove

7. **Name the proof that remains.** For each test to delete, merge, or move down, name the test that still guards the behavior, plant the fault, and watch that test fail. Shared lines are no proof, since two tests can run the same code and check different results; neither are age or a clean record. A behavior the product no longer has takes its tests with it. Without proof, the test stays.
8. **Start with what costs most.** Rank by run time times runs, plus false alarms; first make the test cheaper or move it down, then delete doubles. Do it in its own commit, and report time before and after.

**Reply:** the behaviors proven and at which layer, the fault that turned each new test red, the tests removed with the proof that remains, and the time the suite gained or lost.
