---
title: 即時檢查
description: 用一個錯誤範例和它的修法建立檢查，讓之後的編輯在新增的行上收到建議。
---

即時檢查（scoped check）是你自訂的規則，用來在編輯當下給建議：pi 的 `edit` 或 `write` 在指定的檔案裡新增一行，而這一行含有指定文字時，該次工具結果就附上修法。
它只附上建議，編輯內容維持原樣。
從 anchorloop 3.19.0 起，即時檢查由 `pi/validate-tool-use.ts` 執行。停用這個擴充功能，即時檢查和內建驗證器會一起關閉。
如果你是[從本機 checkout 載入 anchorloop](/anchorloop/zh-tw/guide/install/#從本機-checkout-使用)，請在裡面執行一次 `npm install --omit=peer`，安裝檢查要用的 [pi-layers](https://github.com/wayne930242/pi-layers) 函式庫。

## 何時使用

| 錯誤的性質 | 做法 |
| --- | --- |
| 型別規則、linter 或測試寫得出來 | 用那個工具：它能讓執行和 CI 失敗 |
| 看新增行上的一段固定文字就能認出，而且希望作者當下看到修法 | 即時檢查 |
| 那段文字也會出現在正確的行裡，但只看命中的行就能分辨 | 即時檢查搭配[經核准的執行程式](#經核准的執行程式) |
| 要看整個檔案、其他檔案，或需要判斷 | 測試、審查員或指令文字 |

要在新增特定文字時立即提示修法，可以建立檢查並預覽。若需要執行程式，請先親自核准，再[用真實的編輯驗證](#用真實的編輯驗證)。編輯時的提示不能取代能抓到錯誤的回歸測試。

## 建立檢查

從一行錯誤寫法和它的修法開始。這裡的例子是 `import moment from 'moment'` 應改為匯入 `dayjs`。
在 checkout 根目錄啟動的 session 裡，你輸入指令：

```text
/scoped-check create --root . --id no-moment --path "src/**/*.{ts,tsx}" --trigger "from 'moment'" --fix "Import dayjs instead of moment."
```

agent 則用相同欄位呼叫 `scoped_check` 工具：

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

| 欄位 | 內容 |
| --- | --- |
| `root` | 檢查所屬的資料夾：session 的 Git checkout 根目錄，或[受信任的 layer](#哪些檢查會生效) |
| `id` | 1 到 64 個小寫字母、數字、點、底線或連字號，開頭須為字母或數字 |
| `path` | 相對於 `root` 的 glob：`**` 可跨資料夾，`*` 與 `?` 只在單一名稱內比對，`{a,b}` 列出多個選項 |
| `trigger` | 新增行必須包含的固定文字，區分大小寫，限單行、500 字元以內 |
| `fix` | 命中時顯示的建議，500 字元以內，回報時併成一行 |
| `package` | 選填：最近的 `package.json` 必須列出的相依套件 |
| `import` | 選填：檔案必須匯入的模組 |
| `runner` | 選填：[經核准的執行程式](#經核准的執行程式)的 ID |

trigger 逐字元比對：`from 'moment'` 不會命中 `from "moment"`。
指令裡含空格的值要加引號；雙引號內以 `\"` 表示一個雙引號。

建立時會寫入兩個檔案。
`.pi/checks/no-moment.route.json` 決定檢查何時適用：

```json
{ "id": "no-moment", "path": "src/**/*.{ts,tsx}", "trigger": "from 'moment'" }
```

`.pi/checks/no-moment.body.json` 決定回報什麼：

```json
{ "fix": "Import dayjs instead of moment." }
```

建立動作會保留既有檢查：ID 或檔名已被使用時回報錯誤。
要修改檢查，直接編輯這兩個檔案；要移除，兩個一起刪掉。
route 檔接受 `id`、`path`、`trigger`、`package`、`import`，body 檔接受 `fix`、`runner`；出現其他欄位時，整個檔案不採用。
每個檔案上限 8 KiB，同一資料夾只採用依檔名排序的前 128 個 route 檔。
把檔案 commit 進版控，協作者和 linked worktree 才拿得到。

## 使用前先預覽

預覽需要一個目標檔案（可以還不存在）和一行範例新增內容：

```text
/scoped-check preview --target src/date.ts --line "import moment from 'moment'"
```

```text
Checks for src/date.ts:
- no-moment (/Users/you/work/app): matches: Import dayjs instead of moment.
```

工具的寫法是 `{"action": "preview", "target": "src/date.ts", "line": "import moment from 'moment'"}`。
結果逐一列出檢查、所在資料夾和判定：命中、第一個不符的條件（`path`、`trigger`、`package` 或 `import`）、被內層檢查或重複 ID 排除，或是 body 檔、執行程式無法使用的原因。
損壞的檢查檔和未受信任的資料夾也會列出。
預覽和實際編輯用同一套比對邏輯，而且不執行任何程式。

## 用真實的編輯驗證

預覽是把你給的範例直接當成新增行。要確認檢查結果真的出現在工具結果上，得做一次實際編輯，所以採用前先看它失敗一次。

1. 請 agent 用 `write` 把錯誤的那一行寫進一個符合檢查 `path` 的新檔案，例如 `src/probe.ts`。工具結果會附上 `scoped check no-moment src/probe.ts:1: Import dayjs instead of moment.`
2. 請它用 `edit` 把那一行改成正確寫法。工具結果不再出現 `scoped check` 行。
3. 刪掉這個試探檔。用相同內容再寫一次不算新增任何行，所以重做第 1 步前要先刪檔。

第 1 步沒有任何回報，代表檢查沒有套用到這次編輯：用同一個檔案和同一行預覽，並對照[哪些檢查會生效](#哪些檢查會生效)。

## 依框架或匯入縮小範圍

同樣是 `.tsx` 路徑，一個套件可能用 React，另一個用 Vue。`--package` 把檢查綁到相依套件上：

```text
/scoped-check create --root . --id react-widget --path "**/*.tsx" --trigger "legacyWidget(" --fix "Call useWidget instead of legacyWidget." --package react
```

- 從該檔案所在資料夾往上到 checkout 根目錄，最近的 `package.json` 必須在 `dependencies`、`devDependencies` 或 `peerDependencies` 列出 `react`。找不到或讀不了這份檔案時，一律不命中。
- 這份 `package.json` 同時列了兩個 UI 框架（例如 React 和 Vue）時，檔案還必須匯入所指定的那一個（以 React 為例：`react`、`react-dom`、`react-native` 或 `next`）。讓兩個框架各有自己的 `package.json` 也可以。
- `--import` 要求檔案匯入該模組或其子路徑，依註解和字串以外的 `import`、`export … from`、`require()` 判定。超過 256 KiB 的檔案一律不命中。

這兩個選項讀的是 JavaScript 和 TypeScript 專案；其他語言用 `path` 縮小範圍。

## 哪些檢查會生效

session 要在某個 Git checkout 裡工作，而且被編輯的檔案位於同一個 checkout。其他 repository 或任何 repository 之外的檔案，不套用任何檢查。

| 放 `.pi/checks/` 的資料夾 | 需要的信任 |
| --- | --- |
| session 的 checkout 根目錄 | pi 專案信任；根目錄有 `.pi/layer.json` 時還需要 layer 信任 |
| checkout 內且包含該檔案的 layer | pi 專案信任與 layer 信任 |
| checkout 外層的 layer，例如放多個 repository 的資料夾 | layer 信任 |

layer 指含有 `.pi/layer.json` 的資料夾，這個檔案可以只寫 `{}`。
layer 信任設定在 `~/.pi/agent/pi-layers.json`（有設 `$PI_CODING_AGENT_DIR` 時改在該目錄下），例如 `{"trusted": ["~/work"]}`。
想在多個 repository 共用的個人檢查，就放在受信任的上層 layer。

專案含有 pi 保護的資源（例如 `.pi/settings.json` 或 `.pi/extensions`）時，pi 才詢問是否信任。
只有 `.pi/checks/` 不會觸發詢問，pi 把這種專案視為受信任，所以 clone 下來的 repository，它的檢查要像讀 `AGENTS.md` 一樣先看過。
用 `/trust` 存下「不信任」的決定後，下一個 pi 行程起，這個 checkout 的檢查就停用。

linked worktree 使用自己工作目錄裡的 `.pi/checks/`，加上主 checkout 外層受信任的 layer。
兩個資料夾有相同 ID 且都命中時，以內層為準。
同一資料夾裡有兩個 route 檔使用相同 ID，且其中一個命中時，整個 ID 略過不用，工具結果會指出這件事。

## 哪些行算數

- `edit`：patch 新增的行。
- `write`：新檔案的每一行；覆寫既有檔案時，只算和原內容相比新增的行。
- 重新縮排或搬移的行算新增。原本就在、這次沒改到的違規行不會回報。
- 固定文字出現在註解或字串裡一樣命中。

下列情況沒有任何回報：只刪除內容、編輯失敗、`read`、`bash` 和其他工具（透過 shell 改檔也算在內）、編輯沒有回傳可解讀的 patch，以及無法得知原內容的 write（檔案超過 1 MiB，或同一批次第二次改同一個檔案）。
同時寫入多個檔案時，最多保留 8 MiB 的原始內容。超過這個總量的寫入不做即時檢查。改動幅度極大的覆寫，只回報確定是新增的行。

## 判讀結果

即時檢查的訊息排在同一個工具結果的內建驗證器建議之後，最多 4 KiB，放不下的只回報數量。

| 訊息 | 意思 |
| --- | --- |
| `scoped check <id> <file>:<lines>: <fix>` | 固定文字命中，或經核准的執行程式回報有問題 |
| `scoped check <id> <file>:<lines> unavailable: <reason>` | 檢查無法判定，這些行等於沒檢查 |
| `scoped checks: duplicate routes for <id> are skipped: <files>` | 同一資料夾的兩個 route 檔用了相同 ID |
| `scoped checks: <file> <problem>` | 某個檢查檔損壞；該檔的每個版本在一個 session 只回報一次，其他檢查照常執行 |
| `scoped checks: did not run: <reason>` | 即時檢查整體失敗；內建驗證器仍照常執行 |
| 沒有訊息 | 沒有檢查回報任何問題 |

編輯後沒有訊息，不能當作任務通過的證據：任務自己的 anchor 仍要執行。

## 讓檢查保持有效

每次編輯都重新讀取檢查檔，所以新增、修改或刪除檢查，從下一次成功的編輯起就生效，不必 `/reload`。layer 信任和執行程式核准也一樣。

檔案移出 `path`、要找的文字改了名稱、最近的 `package.json` 拿掉該相依套件，或那份檔案多了第二個框架時，檢查會無聲地失效。
圖層不再受信任或信任檔讀不到時，檢查也可能靜默停用。同一個 `did not run` 錯誤在一次工作階段中可能只出現一次。看到這個錯誤，或改過信任設定、圖層、相依套件後，請用原來出錯的那一行再預覽一次。linter 規則或測試已涵蓋的檢查，就刪掉。

## 經核准的執行程式

執行程式（runner）是判斷命中的行是否真的有問題的程式。檢查只用 ID 指名它；這個 ID 實際執行什麼，只由你在專案之外的登錄檔決定。

舉例來說，trigger 設成 `moment` 能涵蓋兩種引號寫法，但也會命中名為 `moment` 的變數。下面這支程式存在專案外的 `~/.pi/checkers/moment-import.mjs`，只留下匯入敘述：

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

建立使用它的檢查：

```text
/scoped-check create --root . --id moment-import --path "src/**/*.{ts,tsx}" --trigger "moment" --fix "Import dayjs instead of moment." --runner moment-import
```

建立動作只記下 ID，並回報這個檢查在你核准前無法使用。

### 核准執行程式

在 `~/.pi/agent/anchorloop-runners.json`（有設 `$PI_CODING_AGENT_DIR` 時改在該目錄下）加一筆，路徑換成你自己的：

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

| 欄位 | 內容 |
| --- | --- |
| `id` | 檢查裡的 `runner` 值 |
| `source` | 放這個檢查的 `.pi/checks/` 所在資料夾 |
| `checkout` | session 工作的 repository |
| `program` | 可執行檔的絕對路徑 |
| `args` | 選填的固定文字引數 |

`source` 和 `checkout` 要寫完整的絕對路徑，不能用 `~`；「not approved」訊息會列出這兩個值。
linked worktree 共用主 checkout 的核准。其他 repository，或搬過位置的 repository，需要各自的一筆；每組 `id`、`source`、`checkout` 只能有一筆。
登錄檔、程式和 `args` 裡的檔案都要放在專案和所有適用圖層之外。若登錄檔的預設位置本來就在某個個人圖層裡，例如家目錄，該圖層不受這項圖層限制。

接著用真實的編輯驗證兩個方向：`import m from "moment"` 會收到建議，`const moment = now();` 則沒有回報。

### 程式收到什麼、能做什麼

程式從標準輸入讀到一筆 JSON 請求。`path` 是相對於檢查所屬資料夾的路徑，`additions` 只包含含有 trigger 的新增行：

```json
{ "path": "src/date.ts", "additions": [{ "line": 1, "text": "import moment from 'moment'" }] }
```

結束代碼 0 代表沒問題，1 代表有問題，此時顯示該檢查的 `fix`。
其他結束代碼、超過 2 秒，或輸出超過 16 KiB，都視為檢查無法使用；輸出內容本身一律丟棄。
Node 遇到未捕捉的錯誤會以 1 結束，所以範例自行攔下錯誤並以 2 結束。
單筆請求上限 64 KiB，一次編輯最多啟動四次執行程式，同時最多四個行程。

程式以你的使用者帳號的完整權限執行，沒有沙箱。
extension 啟動它時不經過 shell，工作目錄是檔案系統根目錄，環境變數只有 `PATH=/usr/bin:/bin` 和 `LANG=C`（Windows 上只有 `SystemRoot`）。
因此以 `#!/usr/bin/env node` 開頭的腳本找不到裝在其他位置的 Node：把直譯器寫在 `program`，腳本放進 `args`。
核准認的是路徑，不認檔案內容，程式改過之後，下一次編輯就執行新版本。
只核准自足的程式：它把請求當資料處理，而且不從專案載入任何程式碼或設定。

extension 只讀取登錄檔，檢查檔和專案信任都無法往裡面加指令。
以你的身分執行的任何行程（包括 agent 的 shell）都寫得了這個檔案，所以每一筆請自己寫，也要檢查檔案內容。
