---
title: 專案防呆
description: 用啟動腳本裡的檢查和一個小型 pi extension，擋下專案裡昂貴或重複的指令。
---

專案防呆會拒絕曾經讓你付出代價的指令，例如在同一個 commit 上再跑一次全部測試。
它分成兩部分：

- **腳本裡的檢查**：寫在啟動工作的腳本裡。每個 session、每台機器、每支巢狀腳本都會經過它，所以該不該跑由這裡決定。
- **門口的檢查**：專案裡的一個 pi extension，只擋繞過腳本的指令。

用自己的話提出要求就可以，例如「別讓 agent 在同一個 commit 上跑兩次全測試」。agent 會照 `solid-loop` 的 `write-guard` 流程做。

## 決定在哪裡檢查

| 錯誤的性質 | 做法 |
| --- | --- |
| 檔案裡的程式碼或文字寫錯 | 型別、linter 或測試；只想提醒時用[即時檢查](/anchorloop/zh-tw/guide/scoped-checks/) |
| 工作太早跑、重複跑，或一次跑太多 | 腳本裡的檢查 |
| 指令繞過腳本 | 門口的檢查 |
| 絕對不能發生的損害，例如洩漏金鑰 | 權限、伺服器端規則或沙箱 |

先找出紀錄裡真正出錯的指令。pi hook 只看得到工具呼叫的文字，而那段文字常常看不出原因。
有個專案的 75 個指令都透過一支腳本推送到 CI。「全部都跑」寫在腳本讀取的檔案裡，所以比對指令文字的 hook 一個也擋不到；腳本裡的檢查則會拒絕全部 31 次全測試。

```mermaid
flowchart TD
  A[agent 執行指令] --> B{門口：有沒有繞過腳本？}
  B -->|有| C[擋下，並說明該用哪個指令]
  C --> A
  B -->|沒有| D[專案的腳本]
  D --> E{腳本：該不該跑？}
  E -->|不該| F[拒絕，並說明原因]
  E -->|該跑| G[執行並記下結果]
```

## 寫腳本裡的檢查

這支腳本讓整套 Vitest 測試在每個 commit 上最多跑一次。存成 `scripts/full-tests.mjs` 並 commit。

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

- 結果放在共用的 Git 資料夾，所以同一個 clone 的 linked worktree 看得到彼此的結果。多台機器則需要共用的存放位置。
- 結果檔讀不了時，腳本在測試開始前就停下。
- 只有自己跑完、期間檔案沒有變動的執行才會記錄。中途停掉不算失敗，執行期間新增的 commit 也不算測過。
- 已有結果時要再跑一次，得填寫理由，理由會和新結果存在一起。
- 不論從哪裡啟動腳本，測試都從 repository 根目錄執行。Vitest 裝在子資料夾時，把 `root` 改成那個資料夾。
- 兩次執行同時啟動時，都會通過這道檢查。遇到這種情況，再加上 `running` 紀錄或鎖。

## 寫門口的檢查

規則是 `scripts/guard/rules.ts` 裡的一個普通函式，測試不必啟動 pi 就能呼叫。
請存成 `.ts` 或 `.js`：pi 匯入 `.mjs` 之後會沿用到重新啟動為止，`/reload` 讀不到你之後的修改。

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

它會先去掉 heredoc 內文、引號內的文字、註解和重新導向，所以筆記裡提到這個指令也能通過。
`.pi/extensions/app-guard.ts` 這個 extension 把每個指令交給它：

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

`MonitorCreate` 是另一個套件提供的背景指令工具；你的環境裡能執行 shell 指令的工具都要列進去。
門口的檢查在每個指令之前執行，所以不要讓它讀檔或連網。
只擋已有替代做法的指令，並在訊息裡寫出替代做法。

## 用紀錄裡的指令測試

`scripts/guard/cases.json` 放出錯的指令，以及和它最相近的正當指令：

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

`scripts/guard/rules.test.mjs` 把它們當成文字重播，不會執行任何一個：

```js
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { door } from "./rules.ts";

const { blocks, allows } = JSON.parse(readFileSync(new URL("cases.json", import.meta.url), "utf8"));
for (const command of blocks) test(`blocks ${command}`, () => assert.ok(door(command)));
for (const command of allows) test(`allows ${command}`, () => assert.equal(door(command), undefined));
```

把 `node --test scripts/guard/rules.test.mjs`（Node 22.18 以上）和你的快速測試一起跑，CI 也要跑。拿掉規則試一次，確認 `blocks` 的案例會失敗。

## 在 pi 裡驗證

1. 在專案裡啟動 pi，詢問時選擇信任。session 已經開著而且專案受信任時，輸入 `/reload`。
2. 請 agent 執行 `npx vitest run --help`。結果會是 `app-guard` 的訊息。防呆沒生效時，這個指令也只會印出說明。
3. 請它執行一個測試檔。指令照常執行。

第 2 步沒有擋下，代表 extension 沒有載入：確認 session 是從放 `.pi/extensions/` 的資料夾啟動，而且專案已受信任。先前選了不信任的話，用 `/trust` 改成信任，再重新啟動 pi。

## 擋不到的情況

- 門口的檢查只認得規則裡的寫法。`npm test` 會通過，所以讓那個 script 呼叫 `node scripts/full-tests.mjs`。
- 從其他專案或子資料夾啟動的 session 不會載入門口的檢查。腳本裡的檢查仍然有效。
- 沒有這些檔案的分支或 worktree，兩部分都沒有。
- 你自己用 `!` 輸入的指令屬於另一種事件，門口的檢查不會管。
- agent 可以改寫指令或規則。防呆是用來避免意外，不是資安邊界。
- 處理函式拋出錯誤時，pi 會擋下該指令。沒有載入成功的 extension 什麼都擋不了。

## 修正誤擋

把被擋的指令加進 `allows`，看到測試失敗，再縮小規則並輸入 `/reload`。
同一條規則兩次擋到正當工作，或腳本裡的檢查已讓那種錯誤不可能發生，就移除它。
