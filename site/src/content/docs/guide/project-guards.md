---
title: Project guards
description: Stop a costly or repeated command in your own project, with a check in its launcher and a small pi extension.
---

A project guard refuses a command that already cost you once, such as running every test again on the same commit.
It has two parts:

- **The gate** sits in the script that starts the job. Every session, machine, and nested script passes through it, so this is where the decision is made.
- **The door** is a pi extension in the project. It stops only commands that go around the script.

Ask for one in your own words, such as "stop agents from running the full suite twice on one commit". The agent follows the `write-guard` playbook of `solid-loop`.

## Choose where to check

| The mistake | Use |
| --- | --- |
| Wrong code or text in a file | A type, a linter, or a test; a [scoped check](/anchorloop/guide/scoped-checks/) for advice |
| A job started too early, twice, or too large | The gate |
| A command that skips the script | The door |
| Damage that must never happen, such as leaking a key | Permissions, a server-side rule, or a sandbox |

Start from the recorded commands that made the mistake. A pi hook sees only the text of a tool call, and that text often hides the cause.
In one project, 75 commands went through a script that pushed to CI. "Run everything" was written in a file the script read, so a hook on the command text would have stopped none of them. A check inside the script would have refused all 31 full runs.

```mermaid
flowchart TD
  A[Agent runs a command] --> B{Door: does it skip the script?}
  B -->|yes| C[Blocked, with the command to use]
  C --> A
  B -->|no| D[The project's script]
  D --> E{Gate: should it run?}
  E -->|no| F[Refused, with the reason]
  E -->|yes| G[Runs and records the result]
```

## Write the gate

This script runs a whole Vitest suite at most once for each commit. Save it as `scripts/full-tests.mjs` and commit it.

```js
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const refuse = (why) => { console.error(`full-tests: ${why}`); process.exit(3); };

const root = git("rev-parse", "--show-toplevel"), vitest = join(root, "node_modules/.bin/vitest");
if (!existsSync(vitest)) refuse("Vitest is not installed here. Run npm install first.");
if (git("status", "--porcelain")) refuse("commit first; a result belongs to a commit.");
const sha = git("rev-parse", "HEAD"), reason = process.env.RETRY ?? "";
const file = join(resolve(git("rev-parse", "--git-common-dir")), "full-tests.json");
const read = () => (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {});

const earlier = read()[sha]?.result;
if (earlier && !reason)
  refuse(`already ${earlier} on this commit. Use that result or fix the cause; to run again, set RETRY="<why a rerun can differ>".`);

const { status } = spawnSync(vitest, ["run"], { cwd: root, stdio: "inherit" });
if (![0, 1].includes(status) || git("status", "--porcelain") || git("rev-parse", "HEAD") !== sha)
  refuse("the run was stopped or the files changed meanwhile; nothing is recorded.");
writeFileSync(file, JSON.stringify({ ...read(), [sha]: { result: status === 0 ? "green" : "red", reason } }));
process.exit(status);
```

- The results sit in the shared Git folder, so linked worktrees of one clone see each other's. Several machines need a shared place.
- An unreadable result file stops the script before the tests start.
- Only a run that ended by itself on unchanged files is recorded. A stopped run is no failure, and a commit made during the run was not tested.
- The way past an earlier result is a stated reason, stored beside the new one.
- The suite runs from the repository root wherever the script is started. If Vitest lives in a subfolder, set `root` to that folder.
- Two runs started at the same moment both pass this gate. Record a `running` row, or take a lock, when that happens to you.

## Write the door

The rule is a plain function in `scripts/guard/rules.ts`, so tests can call it without pi.
Keep it in a `.ts` or `.js` file: pi keeps an imported `.mjs` file until it restarts, so `/reload` would miss your next change.

```ts
const HEREDOC = /<<-?\s*\\?(["']?)([\w-]+)\1([^\n]*)\n[\s\S]*?\n\s*\2(?=\n|$)/g;
const WRAPPER = /^(\w+=.*|npx|bunx|pnpm|yarn|exec|nohup|time|g?timeout|-.*|\d+[smh]?)$/;
const SELECTS = /^(-t|--(changed|dir|project|shard|testNamePattern))(=|$)/;
const TAKES_VALUE = /^(-c|-r|--(bail|config|environment|maxWorkers|outputFile|pool|reporter|retry|root|testTimeout))$/;

/** Why pi must not run `text`, or undefined. */
export function door(text: string): string | undefined {
  const shell = text
    .replace(HEREDOC, "$3")
    .replace(/"[^"]*"|'[^']*'/g, "quoted")
    .replace(/(^|\s)#.*$/gm, "")
    .replace(/\d*[<>]+&?\s*[^\s;&|()]+/g, " ");
  for (const command of shell.split(/[\n;&|()]+/)) {
    const words = command.trim().split(/\s+/);
    while (words.length && WRAPPER.test(words[0])) words.shift();
    if (!/(^|\/)vitest$/.test(words.shift() ?? "")) continue;
    if (words[0] === "run") words.shift();
    else if (words.some((word) => /^(-h|-v|--help|--version)$/.test(word))) continue;
    const selected = words.some((word, i) => SELECTS.test(word) || (!word.startsWith("-") && !TAKES_VALUE.test(words[i - 1] ?? "")));
    if (!selected) return "this runs every test. Name the test files, or use `node scripts/full-tests.mjs` from the repository root.";
  }
}
```

It drops heredoc bodies, quoted text, comments, and redirections first, so a note that mentions the command passes.
The extension in `.pi/extensions/app-guard.ts` hands it each command:

```ts
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { door } from "../../scripts/guard/rules.ts";

export default function (pi: ExtensionAPI) {
	pi.on("tool_call", (event) => {
		const { command } = event.input as { command?: unknown };
		if (!["bash", "MonitorCreate"].includes(event.toolName) || typeof command !== "string") return;
		const why = door(command);
		if (why) return { block: true, reason: `app-guard: ${why} Blocked by mistake? Add the command to "allows" in scripts/guard/cases.json, fix the rule, and tell the user.` };
	});
}
```

`MonitorCreate` is the background command tool of a separate package; list every tool in your setup that runs shell commands.
Keep the door free of file reads and network calls, because it runs before each command.
Block only what has a ready alternative, and name that alternative in the message.

## Test it with recorded commands

`scripts/guard/cases.json` holds the mistake and its nearest legitimate neighbors:

```json
{
  "blocks": [
    "npx vitest run",
    "npx vitest",
    "cd app && CI=1 npx vitest run --maxWorkers 4 > /tmp/all.log 2>&1",
    "npx vitest run > /tmp/all.log 2>&1; echo $?",
    "(cd app && timeout -k 10s 600 pnpm vitest run --reporter verbose) # all tests"
  ],
  "allows": [
    "npx vitest run src/date.test.ts > /tmp/one.log 2>&1; echo $?",
    "npx vitest run --changed",
    "npx vitest --version",
    "node scripts/full-tests.mjs",
    "git commit -m \"Explain why npx vitest run is slow\"",
    "cat > notes.md <<'END-MD'\nnpx vitest run\nEND-MD"
  ]
}
```

`scripts/guard/rules.test.mjs` replays them as text and runs none of them:

```js
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { door } from "./rules.ts";

const { blocks, allows } = JSON.parse(readFileSync(new URL("cases.json", import.meta.url), "utf8"));
for (const command of blocks) test(`blocks ${command}`, () => assert.ok(door(command)));
for (const command of allows) test(`allows ${command}`, () => assert.equal(door(command), undefined));
```

Run `node --test scripts/guard/rules.test.mjs` (Node 22.18 or later) with your fast tests and in CI. Take the rule out once and see the `blocks` cases fail.

## Prove it in pi

1. Start pi in the project and trust it when pi asks. In a session that is already open and trusted, type `/reload`.
2. Have the agent run `npx vitest run --help`. The result is the `app-guard` message. Without the guard, the command only prints help.
3. Have it run one test file. The command runs as usual.

A quiet step 2 means the extension did not load: check that the session started in the folder that holds `.pi/extensions/`, and that the project is trusted. After a declined question, trust it with `/trust` and restart pi.

## What it leaves open

- The door knows only the spellings in its rule. `npm test` passes, so let that script call `node scripts/full-tests.mjs`.
- A session started in another project or in a subfolder does not load the door. The gate still applies.
- A branch or worktree without the files has neither part.
- Commands you type yourself with `!` are a different event, so the door leaves them alone.
- An agent can rewrite the command or the rule. A guard prevents accidents; it is not a security boundary.
- pi blocks the command when the handler throws an error. An extension that failed to load blocks nothing.

## Repair a false block

Add the blocked command to `allows`, see the test fail, then narrow the rule and type `/reload`.
Remove a rule that blocks legitimate work twice, or whose mistake the gate now makes impossible.
