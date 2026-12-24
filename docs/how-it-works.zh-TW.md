# anchorloop 擴充功能的運作方式 <!-- source: docs/how-it-works.md @ ae81474 -->

這裡詳述 [README](../README.zh-TW.md) 提到的功能。skill 告訴 agent 怎麼工作，兩個 pi 擴充功能則負責能快速判斷的檢查，都不會啟動新一輪對話。只有 `pi/validate-tool-use.ts` 會註冊工具 `scoped_check` 和對應的 `/scoped-check` 指令。

| Extension | 作用 | 章節 |
| --- | --- | --- |
| `pi/close-guard.ts` | 一次執行停下時，若這個 session 改過檔案之後 anchor 沒有通過的執行，就加上一行提醒。 | [收尾守門](#the-close-guard) |
| `pi/validate-tool-use.ts` | 每次編輯後驗證 skill、指令檔與 spec，並對新增的行執行你的即時檢查。 | [驗證器](#validators) |

## 收尾守門

值得用程式碼檢查的主張只有一個，就是一次執行最後的那句話：它指定的檢查，在它留下的這棵樹上通過了。
執行停下時，`pi/close-guard.ts` 讀 session 的 branch；若這個 session 改過的檔案之後，它的 anchor 沒有通過的執行，就在 session 加上一行簡短提醒。
這一行會顯示在對話紀錄裡，並隨下一個提示送到模型；它不會開啟新的一輪。

<details>
<summary>什麼算 anchor、什麼算變更、什麼算通過的執行</summary>

session 的 anchor 是 brief（也就是第一則使用者訊息）或 agent 文字裡最後一行標示檢查的行（`Anchor:`、`Reality anchor:`、`Gate:`、`Gates:`、`Check:`、`Checks:`、`Verify:`、`Verification:`、`Done when:`、`檢查：`、`驗證：`、`驗收：`；粗體、清單與標題標記也算；`Anchor:` 以外的標示，要那一行含反引號指令才算）。branch 上沒有 pi-todo-ledger 的 `todo/v1` 快照時，`todo` 呼叫最後指定的 anchor 若較晚出現，就取而代之：守門先讀呼叫本身，再依序讀每個 `tasks[]` 項目；每次從 `anchor`、`metadata.anchor` 依序取第一個非空白字串，都沒有時改取 straw-boss 檢查規格的 `metadata.sb.spec.check.run`。
有帳本時，todo 自己的檢查從最新的快照讀出：有 `check` 時只看它，也就是它的 `commands`（從不含 `setup`）；只有判定或交由 runner 的檢查，則看它的 `verdicts` 是否記為通過，兩者都不要求執行；沒有 `check` 時，依序是它的 `anchor`、`metadata.anchor`、檢查規格的 `run`。這些都沒有的 todo，以 session 的 anchor 判斷。
anchor 裡每個反引號包住的指令都是一項檢查；沒有反引號的 todo anchor 整個視為一條指令，只有在第一個字不能執行、而且帶有文句特徵時才視為文句：開頭是大寫字首的字、後面接一般小寫單字，或含 CJK 文字，或引號外有 `, `。能執行的字指路徑（`./x`、`~/x`、`dir/x`）、`ENV=` 環境變數設定、PowerShell 的 `Verb-Noun` cmdlet、`cd` 這類 shell 內建指令，或 `PATH`、repository 的 `.venv/bin`、`node_modules/.bin` 裡的執行檔。
宣告的 anchor 若沒有指令，例如 reviewer 的判定或某個人的驗收，除非它是 todo 的 `check.verdicts`，否則不在判斷範圍內；讀起來是文句的 todo anchor，要靠記在該 todo 上的通過 evidence，或指令包含整段文字的通過執行來達成。
綁定分支（`metadata.boundBranch.ref`）且有 `check` 的 todo，由帳本而不是 branch 判斷：守門透過 `todo:phase` 事件問 pi-todo-ledger 0.17.0 以上版本（帶 `fresh: true`，剛做的 commit 才算數），依帳本在綁定分支 head 上見證的執行（含在該 todo 上啟動的子代理的執行），現在 `todo update { status: "completed" }` 會不會被接受。會被接受的 todo，要等它的變更碰過的每個檔案都已 commit 才不提醒；還有沒 commit 的（依 `git status --porcelain` 判斷，git 無法回答時也算），帳本判斷的 head 就沒有那項變更，守門於是照上面的方式從 branch 判斷這個 todo，缺執行的那一行最後加上 `commit the change and run it on the new head`。否則那一行列出它的檢查還缺什麼：要連同 head 記下的判定、runner 的結果、在 head 上沒有見證通過執行的指令，或沒有見證失敗執行的 `new` 指令，都沒有時列出帳本的理由；太長時先縮短指令清單，head 與 `Also:` 清單保持完整。六秒內沒有回答、回答被拒、回答不合約定，或回答裡沒有這個 todo 時，守門照上面的方式從 branch 判斷它；沒有 `uid` 的 todo 不會去問。

變更是成功的 `write` 或 `edit`，報告與計畫除外：位在 session 的 repository 之外（從工作目錄往上最近一個含 `.git` 的目錄，沒有則是工作目錄本身），例如 `/tmp` 裡的，或 repository 裡 `scratch/`、`tmp/`、`*reviews/` 目錄之下的文字檔（`.md`、`.markdown`、`.txt`、`.rst`）。其他文字檔，例如根目錄的 `README.md` 或 `AGENTS.md`，都算變更，但程式變更之後寫的文字檔不會移動最後一次變更，所以檢查之後才寫的 changelog 不會讓檢查失效。
每次變更屬於改動當下進行中的 todo，其中有 anchor 的存在時只屬於那些；沒有進行中的 todo 時，屬於 session。工作在子代理裡進行的 todo 不承接變更：帳本把子代理的執行綁到它身上（`metadata.herdr`），而且它的 `owner` 仍是那個子代理；父代理在它旁邊做的變更屬於 session，子代理自己的編輯則在子代理的 session 裡。`owner` 改掉之後，這個 todo 又由父代理處理。
一次檢查的執行，是指令內容包含該檢查文字的 `bash` 呼叫，或以 `MonitorCreate` 啟動、結果已送回的 monitor（連續空白視為一個），所以 `uv run pytest -q tests/` 也算 `pytest -q` 的執行。
結束代碼為 0 的執行才算通過；`todo` 呼叫記下的每一筆 `evidence`，都算作其 `command` 所含每項檢查的一次執行，依 `result` 算通過或失敗，而一項檢查以最晚的執行或紀錄為準。todo 只計記在它身上的紀錄，session 計所有紀錄；`ref` 為 `child:<id>` 的紀錄，或記在子代理 todo 上的紀錄，都不能涵蓋父代理的變更。

某個 todo 或 session 有變更，而且它沒有 anchor、之後也沒記下通過的 evidence，或某項檢查最近一次執行早於它的最後一次變更或失敗，或它文句式的 anchor 之後沒有通過的 evidence 時，守門才會出聲。不屬於任何 todo 的變更，要等 session 開始這個迴圈才算數：讀過某個 anchorloop skill 的 `SKILL.md`、說過 anchor，或有帶 anchor 的 todo；從沒這麼做的 session（例如只改一段文字）不會因此收到提醒。
那一行會列出還缺的檢查和所屬的 todo，例如：

```text
anchorloop: no passing run of `pytest -q` after the last change under #3.
```

文句式的 anchor 則改為 `anchorloop: the anchor of #3 names no command; once it is met, record evidence for #3 with todo update.`；以判定判斷的檢查則是 `anchorloop: 1 verdict of #3's check not recorded as passing; once met, record each with todo update { id: 3, verdict: { index, who, result } }.`，綁定分支的 todo 在 `result` 後面多一個 `head`，git 讀得到綁定分支的 head 時直接填入；同時有好幾項該提醒時，那一行列出最晚的一項，其餘列在 `Also:` 之後，下面的 evidence 提醒也這樣列出同時該提醒的項目。
提醒過後，那一行列到的每個範圍裡的每次變更都算已提醒，之後在該範圍的變更也算，直到它的檢查有通過的執行或紀錄為止；範圍裡還有未提醒的變更時才該提醒。對以指令 anchor 判斷的 todo（不論是它自己的還是 session 的），清單裡那個 todo 本身有變動時，它的變更又算未提醒；其他 todo 的變動不會。這是刻意與 3.6.0 不同的地方：3.6.0 只要 todo 清單一變動就再提醒一次，改成每一段連續變更提醒一次就不會一直重複，而 3.6.0 在沒有帳本時本來就是每個 session 只提醒一次。branch 上沒有 `todo/v1` 快照時，一行提醒管到 session 結束，與 3.6.0 相同。
檢查仍缺就標為完成的 todo，在完成時再提醒一次，之後不再提醒；從清單刪除或清空的 todo 不再被點名，它的變更改以 session 的變更判斷，每次變更各自保留是否已被提醒過；文句式的 anchor 每一段連續變更只提醒一次。
變更所屬的 todo 在等待時，守門也不提醒，也就是該 todo 尚未完成，且設了 `metadata.waitsOn`，或 `metadata.until` 的時間還沒到（即 pi-todo-ledger 的 `waitsOn`、`until` 欄位；`until` 須是以 `T` 連接、日期真實存在的 ISO 日期或日期時間，也就是帳本與 straw-boss 接受的格式）；session 的變更，則在每個進行中的 todo 都在等待時不提醒，但最後一次變更之後有 todo 被標為完成時仍會提醒。
因為合併列車收下車廂而由帳本的移交事件完成的 todo（pi-todo-ledger 0.23.0 以上，`handedOver`），不會有提醒，也不會要求補記 evidence，因為檢查已由列車負責。只有這個 session 裡前一刻還沒完成的 todo，守門才採信這個欄位；`todo` 匯入進行中一律不採信，因為匯入的檔案可能帶著它。這個 todo 之後刪除或清空，它的變更仍歸列車。車廂被退回時 todo 會重新開啟，它的變更也重新列入判斷。
以 `coordinating` skill 預設的計畫紀錄寫下的計畫，用的正是守門讀的欄位：每項任務的 `anchor`，以及寫在 `metadata.waitsOn` 或 `metadata.until` 的等待；計畫交給子代理的任務，要等帳本把子代理的執行綁到它身上（`metadata.herdr`），才算子代理的。

若已安裝 pi-todo-ledger，守門也會在未綁定分支的 todo 自己的 `anchor` 通過後指出 todo 編號，請 agent 用 `todo update` 補記尚未登錄的執行：每次執行各佔一筆 `evidence`，填入 `command`、`result: "pass"`，若知道當時的版本則一併填入 `sha`。綁定分支的 todo 不會收到這一行，因為帳本自己見證它的執行。
守門把 branch 上的 `todo/delta-v1` 變更依序套用到最近一份 `todo/v1` 快照，據此辨認 todo；檢查是否通過，看的是 bash 執行結果，不是帳本。
要收到這項提醒，每個檢查都須在最後一次編輯後按原指令執行並通過（前面可加簡單的 `cd dir &&` 或 `uv run`）；只印出指令或掩蓋失敗的呼叫不能當作證據。
同一次執行只提醒一次，agent 在下次收到提示時才會看到；帳本仍由 agent 寫入。
一切都從 branch 讀出，所以恢復或重新載入的 session 讀到的是同樣的狀態。

</details>

## 驗證器

skill 與指令檔常有小地方偏掉，寫下的當下最容易便宜地抓到。
同一個處理程序也執行專案的[即時檢查](https://wayne930242.github.io/anchorloop/zh-tw/guide/scoped-checks/)，對編輯新增的行提出建議。

<details>
<summary>驗證什麼，規則放在哪裡</summary>

每次 `write` 或 `edit` 後，`pi/validate-tool-use.ts` 在行程內驗證該檔（`pi/support/validators.ts`，移植自 `hooks/validators/`）。
它替 `SKILL.md`（每次編輯最多三則紅線提醒）、指令檔（`AGENTS.md`、`CLAUDE.md`、`GEMINI.md`、`rules/`）和 `docs/specs/` 產出物附上建議。
不需要 Python。
`hooks/` 的 Python 驗證器仍供 `validate_all.py` 和對照測試使用。

</details>
