# Write a project guard

**Own one recorded mistake.** Collect the exact tool calls that made it before choosing a layer: the text a hook sees often hides the cause (a flag inside a file, a push inside a script).

1. **Pick the layer that saw it.** Code or text in an edit: type, lint, test, or `scoped_check` for advice. Starting, repeating or sizing a job: the launcher. A command that skips the launcher: a pi hook. Damage that must never happen: permissions, a server-side rule or a sandbox; a hook reads words and can be passed.
2. **Gate in the launcher.** Commit the script that starts the job and have it refuse there, since every session, machine and nested script passes through it. Read earlier results by revision and content of the job. If they cannot be read, refuse. Record only a run that ended by itself on unchanged files, under the revision it started with. Accept an override only as a stated reason, written beside the result.
3. **Door in `.pi/extensions/<project>-guard.ts`.** On `tool_call`, pass the `command` of `bash` and `MonitorCreate` to a pure function in a `.ts` or `.js` file (`/reload` keeps an old `.mjs`) and return `{ block: true, reason }`. Match parsed commands, not raw text, so heredocs and quoted prose pass. Read no file and call no network. Block only what has a ready alternative; leave preferences to instructions.
4. **Message.** State what the call would do, the command to use instead, and how to report a false block.
5. **Cases.** Keep one file of recorded commands: `blocks` holds the mistake, `allows` its nearest legitimate neighbors. Run it with the project's fast tests, see it red without the rule, then replay recent session commands and read every hit.
6. **Prove it loaded.** After `/reload`, have the agent run one blocked command. The extension loads from the session's own folder once pi trusts the project, so a session started elsewhere or in a subfolder has only the gate.
7. **False block.** Add the command to `allows`, see it red, narrow the rule, `/reload`. Remove a rule that blocks legitimate work twice, or whose mistake the gate now makes impossible.

**Reply:** the recorded mistake, the layer and why, the red and green runs, replay hits (right and wrong), and what stays uncovered.
