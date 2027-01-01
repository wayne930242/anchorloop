# Testing

**You own what the tests prove.** The suite is the smallest set in which every behavior that matters has a test that fails when it breaks; coverage is neither a target nor a gate. What a gate or a release runs, a flaky gate, and removing a test: [test-suite](test-suite.md).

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
3. **Assert the result, through the public entry.** Check returned values, stored state, output, and messages that leave the system. Use real collaborators where they are fast and deterministic, and a double only at a boundary that is slow, random, or outside the system; assert a call only when the call is itself the result, such as a sent payment. Take the expected value from a source other than the code under test (the requirement, a worked example, a known-good literal), and a double's behavior from a recorded response or the dependency's own types. When a test breaks though the behavior held, rewrite it to assert the result.
4. **Show that it can fail.** Each new test is red once for the stated reason: before the fix or feature, or, when the code already exists, by breaking the behavior once and restoring it. Rewrite or drop a test that stays green.

**Reply:** the behaviors proven and at which layer, and the fault that turned each new test red.

---

Independent expected values and doubles adapted from [mattpocock/skills](https://github.com/mattpocock/skills) `tdd` (MIT License, Copyright (c) 2026 Matt Pocock), revision `558baad`.
