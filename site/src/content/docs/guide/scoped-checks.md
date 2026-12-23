---
title: Scoped checks
description: Comment on the lines an edit adds, with checks you create from a bad example and its fix.
---

A scoped check is a rule of your own that comments on an edit: when a line that pi's `edit` or `write` adds holds a given text, in a given set of files, the fix appears on that tool result.
It comments and leaves the edit as it is.
Scoped checks run inside `pi/validate-tool-use.ts` starting with anchorloop 3.19.0. Turning that extension off disables both scoped checks and the built-in validators.
When you [load anchorloop from a local checkout](/anchorloop/guide/install/#work-from-a-checkout), run `npm install --omit=peer` in it once, which installs the [pi-layers](https://github.com/wayne930242/pi-layers) library the checks use.

## When to use one

| The mistake | Use |
| --- | --- |
| A type rule, a linter, or a test can express it | That tool: it can fail a run and CI |
| Literal text on an added line identifies it, and the author should see the fix at once | A scoped check |
| The literal also matches good lines, and the matched lines alone tell them apart | A scoped check with an [approved runner](#approved-runners) |
| Deciding takes the whole file, other files, or judgment | A test, a reviewer, or an instruction |

For immediate advice on a literal, create a check and preview it. If it needs a runner, approve that program yourself before you [try a real edit](#prove-it-on-a-real-edit). An edit comment cannot replace a failing regression test.

## Create a check

Start from a bad line and its repair. Here `import moment from 'moment'` should import `dayjs`.
In a session started at the checkout's root, you type:

```text
/scoped-check create --root . --id no-moment --path "src/**/*.{ts,tsx}" --trigger "from 'moment'" --fix "Import dayjs instead of moment."
```

The agent calls the `scoped_check` tool with the same fields:

```json
{
  "action": "create",
  "root": ".",
  "id": "no-moment",
  "path": "src/**/*.{ts,tsx}",
  "trigger": "from 'moment'",
  "fix": "Import dayjs instead of moment."
}
```

| Field | Value |
| --- | --- |
| `root` | The folder that owns the check: the session's Git checkout root or a [trusted layer](#which-checks-apply) |
| `id` | 1 to 64 lowercase letters, digits, dots, underscores, or hyphens, starting with a letter or digit |
| `path` | A glob relative to `root`: `**` crosses folders, `*` and `?` stay inside one name, `{a,b}` lists alternatives |
| `trigger` | Case-sensitive literal text of one line, at most 500 characters, that an added line must hold |
| `fix` | The advice shown on a match, at most 500 characters, reported on one line |
| `package` | Optional: a dependency the nearest `package.json` must name |
| `import` | Optional: a module the file must import |
| `runner` | Optional: the ID of an [approved runner](#approved-runners) |

The trigger is matched character for character: `from 'moment'` passes over `from "moment"`.
In the command, quote a value that holds spaces; inside double quotes, `\"` writes a double quote.

Creation writes two files.
`.pi/checks/no-moment.route.json` says when the check applies:

```json
{ "id": "no-moment", "path": "src/**/*.{ts,tsx}", "trigger": "from 'moment'" }
```

`.pi/checks/no-moment.body.json` says what it reports:

```json
{ "fix": "Import dayjs instead of moment." }
```

Creation keeps existing checks: an ID or file name already in use is an error.
To change a check, edit its files; to remove it, delete both.
The route file takes `id`, `path`, `trigger`, `package`, and `import`, and the body takes `fix` and `runner`; any other field refuses the file.
Each file holds at most 8 KiB, and one folder counts its first 128 route files by name.
Commit the files to share them with collaborators and linked worktrees.

## Preview before relying on it

Preview takes a target file, which may be absent, and one sample added line:

```text
/scoped-check preview --target src/date.ts --line "import moment from 'moment'"
```

```text
Checks for src/date.ts:
- no-moment (/Users/you/work/app): matches: Import dayjs instead of moment.
```

The tool form is `{"action": "preview", "target": "src/date.ts", "line": "import moment from 'moment'"}`.
Each check is listed with its folder and outcome: a match, the first condition that rejected it (`path`, `trigger`, `package`, or `import`), an inner check or duplicate that displaced it, or why its body or runner is unavailable.
Broken check files and untrusted folders are listed too.
Preview uses the same matcher as edits and runs no program.

## Prove it on a real edit

A preview takes your sample as the added line. An edit shows that the check reaches the tool result, so see it fail once before trusting it.

1. Have the agent `write` the bad line into a new file inside the check's `path`, such as `src/probe.ts`. The result carries `scoped check no-moment src/probe.ts:1: Import dayjs instead of moment.`
2. Have it `edit` the line into the repair. The result carries no `scoped check` line.
3. Delete the probe file. Writing the same content again adds no line, so delete the file before repeating step 1.

A quiet step 1 means the check did not reach the edit: preview the same file and line, and read [which checks apply](#which-checks-apply).

## Narrow by framework or import

The same `.tsx` path can hold React in one package and Vue in another. `--package` ties a check to the dependency:

```text
/scoped-check create --root . --id react-widget --path "**/*.tsx" --trigger "legacyWidget(" --fix "Call useWidget instead of legacyWidget." --package react
```

- The nearest `package.json`, from the file's folder up to the checkout root, must list `react` under `dependencies`, `devDependencies`, or `peerDependencies`. A missing or unreadable manifest matches nothing.
- When that manifest lists two UI frameworks, such as React and Vue, the file must also import the selected one (for React: `react`, `react-dom`, `react-native`, or `next`). Giving each framework its own `package.json` works too.
- `--import` requires the file to import that module or a subpath of it, read from `import`, `export … from`, and `require()` outside comments and strings. A file over 256 KiB matches nothing.

Both options read JavaScript and TypeScript projects. For other languages, narrow by `path`.

## Which checks apply

The session works in a Git checkout, and the edited file is inside that checkout. A file in another repository or outside any repository gets no checks.

| Folder holding `.pi/checks/` | Trust it needs |
| --- | --- |
| The session's checkout root | pi project trust, and layer trust too when the root has `.pi/layer.json` |
| A layer inside the checkout that holds the file | pi project trust and layer trust |
| A layer above the checkout, such as a folder of your repositories | Layer trust |

A layer is a folder with `.pi/layer.json`, which may be `{}`.
You grant layer trust in `~/.pi/agent/pi-layers.json` (under `$PI_CODING_AGENT_DIR` when set), such as `{"trusted": ["~/work"]}`.
A trusted parent layer is the place for personal checks you want in several repositories.

You are asked for project trust when a project holds resources pi protects, such as `.pi/settings.json` or `.pi/extensions`.
`.pi/checks/` alone raises no question, and pi counts such a project as trusted, so read a cloned repository's checks as you read its `AGENTS.md`.
A "do not trust" decision saved with `/trust` turns the checkout's checks off from the next pi process.

A linked worktree uses the `.pi/checks/` in its own tree, plus the trusted layers above its main checkout.
When two folders have a matching check with the same ID, the inner one wins.
When one folder has two route files with the same ID and either matches, the ID is skipped altogether and the result says so.

## Which lines count

- `edit`: the lines its patch adds.
- `write`: every line of a new file, or the lines added compared with the previous content.
- A reindented or moved line counts as added. A match already in an unchanged line stays quiet.
- The literal also matches inside comments and strings.

These stay quiet: deletions alone, a failed edit, `read`, `bash` and other tools (including edits made through the shell), an edit that returns no readable patch, and a write whose previous content is unknown (a file over 1 MiB, or a second change to the same file in one batch).
The extension keeps up to 8 MiB of previous content across concurrent writes. A write beyond that budget gets no scoped checks. A very large rewrite reports only the lines that are certainly new.

## Read the result

Scoped lines follow the built-in validators' advice on the same tool result, up to 4 KiB, with the rest counted.

| Line | Meaning |
| --- | --- |
| `scoped check <id> <file>:<lines>: <fix>` | The literal matched, or the approved runner reported a finding |
| `scoped check <id> <file>:<lines> unavailable: <reason>` | The check could not decide, so those lines are unchecked |
| `scoped checks: duplicate routes for <id> are skipped: <files>` | Two route files in one folder share the ID |
| `scoped checks: <file> <problem>` | A broken check file, reported once per session for each version of the file, while other checks keep running |
| `scoped checks: did not run: <reason>` | Scoped checks as a whole failed; the built-in validators still ran |
| No line | No check reported anything |

A quiet edit is no evidence that a task passed: run the task's own anchor.

## Keep checks current

Check files are read at every edit, so a created, changed, or deleted check applies from the next successful edit without `/reload`. The same holds for layer trust and runner approvals.

A check goes quiet without notice when its files move outside `path`, the text it looks for is renamed, the dependency leaves the nearest `package.json`, or that manifest gains a second framework.
An untrusted layer or an unreadable trust file can also drop checks silently. A `did not run` error may appear only once per session. After that error or a change to trust, layers or dependencies, preview the bad line again. Delete a check once a linter rule or a test covers it.

## Approved runners

A runner is a program that decides whether matched lines are a finding. A check names it by ID; only your own registry, outside the project, says what that ID runs.

For example, the trigger `moment` catches both quote styles and also a variable named `moment`. This program, saved outside the project as `~/.pi/checkers/moment-import.mjs`, keeps the imports:

```js
try {
  let input = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) input += chunk;
  const imports = /\b(from|import|require)\b\s*\(?\s*["']moment["']/;
  process.exitCode = JSON.parse(input).additions.some(({ text }) => imports.test(text)) ? 1 : 0;
} catch {
  process.exitCode = 2;
}
```

Create the check that uses it:

```text
/scoped-check create --root . --id moment-import --path "src/**/*.{ts,tsx}" --trigger "moment" --fix "Import dayjs instead of moment." --runner moment-import
```

Creation stores the ID and reports the check as unavailable until you approve it.

### Approve a runner

Add an entry to `~/.pi/agent/anchorloop-runners.json` (under `$PI_CODING_AGENT_DIR` when set), with your own paths:

```json
{
  "runners": [
    {
      "id": "moment-import",
      "source": "/Users/you/work/app",
      "checkout": "/Users/you/work/app",
      "program": "/usr/local/bin/node",
      "args": ["/Users/you/.pi/checkers/moment-import.mjs"]
    }
  ]
}
```

| Field | Value |
| --- | --- |
| `id` | The check's `runner` value |
| `source` | The folder whose `.pi/checks/` holds the check |
| `checkout` | The repository the session works in |
| `program` | An executable file, by absolute path |
| `args` | Optional fixed text arguments |

`source` and `checkout` are absolute paths written in full, without `~`; the "not approved" message prints both.
Linked worktrees share the approval of their main checkout. Another repository, or a moved one, needs its own entry, and each combination of `id`, `source`, and `checkout` has one entry.
Keep the registry, program and files in `args` outside the checkout and all applicable layers. An enclosing personal layer that already contains the registry location, such as your home folder, is exempt from the layer restriction.

Then prove both directions on real edits: `import m from "moment"` gets the finding, and `const moment = now();` stays quiet.

### What the program receives and may do

The program reads one JSON request on standard input. `path` is relative to the check's folder, and `additions` holds only the added lines that contain the trigger:

```json
{ "path": "src/date.ts", "additions": [{ "line": 1, "text": "import moment from 'moment'" }] }
```

Exit code 0 means clean and 1 means a finding, which shows the check's `fix`.
Any other exit, more than 2 seconds, or more than 16 KiB of output makes the check unavailable; the output itself is discarded.
Node exits with 1 on an uncaught error, so the example catches errors and exits with 2.
One request holds at most 64 KiB, one edit runs at most four runners, and at most four processes run at once.

The program runs with your user account's full permissions, without a sandbox.
The extension starts it without a shell, from the filesystem root, with `PATH=/usr/bin:/bin` and `LANG=C` as its whole environment (`SystemRoot` alone on Windows).
A `#!/usr/bin/env node` script therefore misses a Node installed elsewhere: name the interpreter as `program` and the script in `args`.
Approval covers paths rather than file contents, so a changed program runs at the next edit.
Approve self-contained programs that treat the request as data and load no code or configuration from the project.

The extension only reads the registry, and neither check files nor project trust can add a command to it.
Any process running as you, an agent's shell included, can write that file, so write each entry yourself and review the file.
