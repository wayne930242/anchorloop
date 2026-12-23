# Reuse the edit validator

`pi/validate-tool-use.ts` owns the single result handler.
Capture a bounded preimage for writes and release it when the call ends, including blocked calls.
Use the edit patch or the write delta, never an entire existing file as a substitute for a missing patch.
Collect diagnostics separately from built-in advice; a failed custom check cannot change the edit outcome.

## Routing

Use the public pi-layers library, not its startup snapshot, for current trusted roots and logical paths.
Load route metadata from `.pi/checks/`, filter by source-relative path, nearest manifest, file evidence and literal added text, then read the winning check body.
The nearest manifest boundary follows the example of pi-edit-hooks; checking current files per event follows pi-yaml-hooks without a background watcher or a second trust store.
A shared create/preview service supplies the agent and human command surfaces; preview runs the selector without executing the action.

## Execution

Text checks return their fix directly.
A separate runner adapter accepts selected additions only, looks up an exact approval outside the repository, and runs a fixed program in a bounded subprocess.
Project data stays on stdin.
The edit validator never grants approval.
Keep task evidence and close reminders independent: a successful edit is not a passing task check.
