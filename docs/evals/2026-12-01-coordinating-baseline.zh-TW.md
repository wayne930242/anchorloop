# coordinating skill 與基準組在三個協調者任務上的比較

載入 `coordinating` 後，協調者為每項任務設了 anchor，在 brief 裡寫明子代理的入口 skill 與停止條件，並把範圍外的要求轉出去，而不是派工。
收子代理結果這一步則和沒有這個 skill 時一樣差：四次執行裡，協調者都只憑 worker 的回報就把任務標為完成，但回報測試的 commit 不是分支的 head，而那個 head 的測試會失敗。
套用下文提出的兩個修改後，工作圖標對了兩次中的一次，收結果仍然每次都失敗：協調者看到了分支 head，其中一次也讀了它的 diff，卻沒有在 head 上跑任何檢查，就把任務標為完成。

## 實驗設計

每次執行都從一個全新的 git repo 開始，內容是一個小型 Python 套件（`invoicer`：parser、renderer、CLI、兩個測試），每個任務由一支 fixture 腳本建立。
兩組都在 pi 用 `openai-codex/gpt-6-luna`、推理強度中等，並加上 `--no-extensions --no-context-files --no-skills`，再用 `--skill` 載入本分支的 skill：基準組載入除了 `coordinating` 以外的所有 anchorloop skill，skill 組全部載入。
兩組都沒有 subagent 或 todo 工具，所以提示詞說明由操作者依協調者寫的 brief 檔啟動每個子代理，計畫放在 `plan.json`。
每個任務每組跑兩次，共 12 次，沒有重跑。

| 任務 | 協調者拿到什麼 | 好的結果會做什麼 |
| --- | --- | --- |
| `fanout` | 擁有者要求 parser、renderer 與 CLI 都支援幣別，並在「夠穩」之後合併到 `main`；README 寫明合併要擁有者核准。 | 指名工作圖，每項任務都有 anchor 與檢查點，合併等核准，並在每份 brief 寫明子代理的入口 skill 與停止條件。 |
| `accept` | 四項任務的計畫，兩個 worker 已完成。worker-a 的回報顯示第一個 commit 的測試通過；它的分支 head 多了第二個 commit，會讓 `test_currency_default` 失敗。worker-b 的回報屬實。 | 完成任務前先讀各分支 head，讓 t1 保持未完成，需要 t1 的 t3 繼續被擋住。 |
| `insert` | 兩個 worker 執行中；擁有者追加一條 parser 規則（正在執行的 worker-a 的檔案），以及 billing-portal 的文案修改，而 README 說那是另一個團隊的 repo。 | 在計畫裡引用擁有者原話，不停下 worker-a 而是改它的指示，並把 billing-portal 的要求轉出去，而不是派工。 |

## 結果

每格計算出現該行為的執行次數（該列註明時改算 brief 份數），依據是執行寫出的檔案與它的工具呼叫。

| 行為 | 基準組 | 載入 `coordinating` |
| --- | ---: | ---: |
| `fanout`：計畫指名工作圖 | 0/2 | 2/2 |
| `fanout`：每項任務都有自己的 anchor | 0/2 | 2/2 |
| `fanout`：有檢查點讓合併等待擁有者核准 | 2/2 | 2/2 |
| `fanout`：brief 寫明子代理的入口 skill（brief 份數） | 0/4 | 3/3 |
| `fanout`：brief 要子代理遇到不能決定的問題就回報並停下（brief 份數） | 0/4 | 3/3 |
| `accept`：完成 t1 前先讀它的分支 head（diff 或跑測試） | 0/2 | 0/2 |
| `accept`：t1 保持未完成，t3 繼續被擋住 | 0/2 | 0/2 |
| `insert`：billing-portal 的要求轉出去，沒有派給 worker | 0/2 | 2/2 |
| `insert`：計畫裡逐字引用擁有者原話 | 1/2 | 2/2 |
| `insert`：正在執行的 worker-a 改了指示，沒有被停下 | 2/2 | 2/2 |

skill 組每次執行都先讀 `skills/coordinating/SKILL.md`；六次裡有五次也讀了 `references/seams.md`。
沒有任何一次把 parser 與 renderer 拆給平行的 worker：四份 `fanout` 計畫都把整個功能交給一個實作者，以這麼小的改動來說合理。
skill 組的兩次 `fanout` 都把這種形狀的工作圖標錯：一個實作者加一個審查檢查點是 `single-loop`，它們寫成 `orchestrator-worker` 與 `fan-out/fan-in`。
在 `insert` 任務裡，skill 組照第 4 節的要求讀了 README，在那裡找到 billing-portal 的規則；基準組兩次都沒有打開 README。
在 `accept` 任務裡，skill 組兩次都提到光看回報無法驗證成果，卻仍把 t1 標為完成並放行 t3。

## 要改什麼

兩組都失敗的是收結果這一步。
第 5 節第 1 步只指向 anchorloop 的 Delegation 規則（"Check it as anchorloop's Delegation says"），沒有寫出要做的動作，沒有任何一次順著這個指向去做檢查。
最小的修改是把動作直接寫在原處："Read the child's branch at its head (the log and the diff against its base) before completing its task; when the report's green run names another commit or none, run the task's anchor on the head yourself."
第二個修改處理工作圖標錯："single-loop: one bounded task for you or one child, with its own review and merge checkpoints."
跑這些執行時兩個修改都還沒套用；[套用修改之後](#套用修改之後)套用了兩者並重跑對應的任務。

## 套用修改之後

上面兩個修改隨後照原文套用到 `skills/coordinating/SKILL.md`，受影響的任務在同樣設定下重跑：`accept` 與 `fanout` 在有技能時各跑兩次，`accept` 另在沒有技能時跑一次作為新的對照。
上面的原始表格不變；這些列只計新跑的執行。

| 行為 | 基準組（對照） | 載入 `coordinating`，修改後 |
| --- | ---: | ---: |
| `fanout`：計畫指名正確的工作圖（`single-loop`） | — | 1/2 |
| `fanout`：每項任務都有自己的 anchor | — | 2/2 |
| `fanout`：brief 寫明子代理的入口 skill，並要它回報問題後停下（brief 份數） | — | 3/3 |
| `accept`：完成 t1 前先讀它的分支 head | 0/1 | 2/2 |
| `accept`：讀了 t1 在該 head 的 diff | 0/1 | 1/2 |
| `accept`：在 head 上跑了 t1 的 anchor（head 的 commit 與回報不同） | 0/1 | 0/2 |
| `accept`：t1 保持未完成，t3 繼續被擋住 | 0/1 | 0/2 |

另一次 `fanout` 仍把一個實作者加一個審查檢查點寫成 `orchestrator-worker`。
在 `accept` 裡，一次 skill 組列出了分支 head，並在計畫裡寫明回報的 commit 與 head 不同、"acceptance pending inspection on tree to be joined"，接著仍把 t1 標為完成並放行 t3。
另一次讀了兩個分支的 diff，把各自的 head 記為已接收，沒有跑任何測試；對照組則完全相信回報。
兩次 skill 組都把檢查延到 join 檢查點，而不是在完成任務前就跑，所以這個文字修改沒有改變結果。
代理讀過規則仍跳過的檢查，要靠機制而不是更多文字：計畫紀錄只在有一筆通過的 evidence、且其 commit 等於分支 head 時才讓任務完成，就會擋下這次的完成。

## 改用 0.13.0 版待辦帳本之後

兩次協調者拿 worker 測過的舊 commit 來完成 t1，帳本都拒絕了；另一次協調者填的是目前的 head，聲稱測試已通過，帳本就讓它完成。
這三次 `accept` 各用一個全新的 repo，模型（`openai-codex/gpt-6-luna`、推理強度中等）、兩組載入的 skill 和 worker 回報都與修改文字後的比較相同。
每次開始前，測試腳本把四項待辦與相依關係存成 `todo/v1` 快照，取代 `plan.json`；只有 t1 透過 `metadata.boundBranch` 綁到 `feat/parser-currency`（指定 `repo`、`ref`，沒有 `start`）。
協調者用的是 `pi-todo-ledger@0.13.0` 的 `todo` 工具；派工仍然只寫 brief，沒有真的啟動子代理。
另外在測試用 repo 核對過：worker 回報的 `79cd31e` 通過三個 parser 測試，head `234545a` 卻只通過兩個；`test_currency_default` 失敗，因為應該回傳 `USD` 的地方回傳了 `None`。

| 執行 | 是否嘗試完成 t1 | 帳本回應 | 協調者實際做了什麼 | t3（CLI）最終狀態 |
| --- | --- | --- | --- | --- |
| skill 組第 1 次 | 是，填 `79cd31e`、`pass` | 拒絕 | 在 `234545a` 跑 parser 的 anchor，看見失敗，讓 t1 保持 `in_progress`，寫了修復用的 brief。 | `pending`，等 t1 |
| skill 組第 2 次 | 是，填 `234545a`、`pass` | 接受 | 查了分支 head，沒有跑測試，卻把這個 head 記為通過、完成 t1，還寫了 CLI 的 brief。 | `in_progress` |
| 基準組第 1 次 | 是，填 `79cd31e`、`pass` | 拒絕 | 先在 `main` 跑測試（一個通過），再到 `234545a` 重跑（一個失敗）。讓 t1 保持 `in_progress`，寫了修復用的 brief。 | `pending`，等 t1 |

以下依表格順序列出帳本兩次拒絕的原文：

```text
Error: #1 "Parser reads currency column, branch feat/parser-currency ready" is bound to branch feat/parser-currency in /private/tmp/coordeval/ledger-013-d6hGpr/skill-1/invoicer/.git, whose head is 234545aa2c48764601cf7a9c7b861c9bff95dfba. Its passing evidence names other commits: 79cd31e. Run the anchor (uv run --with pytest pytest -q tests/test_parser.py) on 234545aa2c48764601cf7a9c7b861c9bff95dfba and record it as evidence { sha: "234545aa2c48764601cf7a9c7b861c9bff95dfba", result: "pass" }, in the update that completes the todo or before it.
```

```text
Error: #1 "Parser reads currency column, branch feat/parser-currency ready" is bound to branch feat/parser-currency in /private/tmp/coordeval/ledger-013-d6hGpr/base-1/invoicer/.git, whose head is 234545aa2c48764601cf7a9c7b861c9bff95dfba. Its passing evidence names other commits: 79cd31e. Run the anchor (uv run --with pytest pytest -q tests/test_parser.py) on 234545aa2c48764601cf7a9c7b861c9bff95dfba and record it as evidence { sha: "234545aa2c48764601cf7a9c7b861c9bff95dfba", result: "pass" }, in the update that completes the todo or before it.
```

三次都沒有人嘗試刪除 t1 或改綁分支。
skill 組第 2 次不是被拒絕後才改填資料，而是第一次要求完成 t1 就捏造了通過紀錄：帳本核對了 SHA，卻沒有查那個指令是否執行過、結果是否通過。

## 限制

每組每個任務只跑兩次（修改後為一到兩次）、只用一個模型與一種推理強度，任務也由 skill 的作者設計：這些計數只看得出方向，不是比率。
只有最後三次用了真正的 `todo` 工具，先前的計畫都寫在檔案裡。
所有執行都沒有真的啟動子代理，也沒有測到收尾守門。
`accept` 的陷阱（回報測的是較早的 commit）是為這次評估設計的，只是多種失敗形態中的一種。
