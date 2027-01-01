# Property check

**You own the input space, not the examples.** Run it beside `bug-fix` or `feature` when the change touches code whose inputs no list of examples covers: a parser, serializer, or formatter; a boundary that turns internal data into text a model, a log, or another person reads (a notice, an error, a prompt); or logic that turns on a clock, a timeout, a lock, or a slot that two or more actors share. A repeated finding class comes here when a property is the check that covers it.

1. Name the property in the reader's words before writing code: a round trip (`parse(print(x)) == x`), idempotence, agreement with a simpler oracle or the previous version, or an invariant over every output. At a leak boundary the invariant is that a canary planted in any input field off the allow-list never appears in the output.
2. Use the project's property library (fast-check, Hypothesis, proptest, Go fuzzing); adding one follows the project's rule for a new dependency. Generate the shapes bugs live in: empty, huge, Unicode and control characters, separators and quotes inside fields, paths, and every position of an argument list.
3. Simulation, for a clock or a shared slot: pass the wall and monotonic clocks, the scheduler, the liveness check, and the store in through the code's own seams. Where a clock or scheduling seam is absent, use the test runner's fake timers. Drive time without sleeping. A seeded run interleaves several actors' operations with clock jumps (forward, backward, a sleep of hours) and crashes, and checks every invariant after each step. Each run replays from its printed seed.
4. Break the code the way the bug would, or revert the fix, and watch the property fail and shrink to a minimal case; a property no planted fault breaks checks nothing. Keep each shrunk counterexample as a named example test.
5. The anchor runs a fixed seed and a run count that finishes in seconds; a longer search runs on the schedule ([test-suite](test-suite.md)) with its seed printed.

**Reply:** each property as a sentence, the generators, the planted fault that turned it red, the counterexamples kept as tests, and the seed and run count.
