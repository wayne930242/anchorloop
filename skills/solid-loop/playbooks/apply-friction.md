# Apply friction notes

**Own one action per note.** Pair `Led by` (instruction or expected behavior) with `Found` (observed result).

1. Require an expected/observed mismatch with evidence of its cause, or two manual runs of the same task; otherwise mark unsupported. A tool slip no instruction or script owns needs no rule.
2. Choose **Mechanism** first and **Hold the Size**. For misses, false alarms, opaque errors, slow or broken scripts or work done manually twice, run a regression red on the case, then fix or add the check or script itself. For instruction fixes below, state why no stronger mechanism works.
3. **Misdirection:** rewrite or delete the line `Found` contradicts, including implications.
4. **Gap:** search the agent system. Sharpen the pointer or description for an existing fact; otherwise place one sentence per **Placement**. Turn SHAs, versions and run paths into durable rules or checks.

**Reply:** one pair per note:

```text
Friction: <Found> (check | script | misdirection | gap | unsupported)
Action: <red case and repair | line or pointer changed | location | unsupported>
```
