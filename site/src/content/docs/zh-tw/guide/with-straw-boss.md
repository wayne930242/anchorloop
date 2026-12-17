---
title: 搭配 pi-straw-boss 使用
description: "pi-straw-boss 的指揮鏈與 anchorloop 的 loop 怎麼接在一起：計畫、合併列車與 session 交接。"
---

[pi-straw-boss](https://wayne930242.github.io/pi-straw-boss/docs/zh-tw/) 決定誰在哪裡工作：每個分頁一個主 agent、每個工作區一座塔台、給你用的主塔台，以及負責合併的整合員與列車 session。
anchorloop 決定每個 session 裡什麼才算完成：anchor、最後一次變更之後它通過的執行，以及審查規則。
anchorloop 不靠 pi-straw-boss 也能用，而 pi-straw-boss 的合併列車需要 `integrating` 與 `deploying` 兩個 skill；合起來用，一張票從計畫走到併入，每一步都有證據。

這一頁只講兩者之間的接縫；各專案自己的頁面會說明其餘部分。

## 誰做什麼

<!-- 來源：~/projects/pi-straw-boss 的 docs/how-it-works.md（各種位置、main 的種類）、prompts/main.md、prompts/integrator.md、prompts/train.md；anchorloop 的 skills/anchorloop、skills/coordinating 與 skills/integrating。 -->

| Session | pi-straw-boss 給它 | anchorloop 給它 |
| --- | --- | --- |
| 主 agent（`coordinator`） | 該分頁的指揮鏈：做計畫、派 worker、問 boss。 | `coordinating` skill：工作圖、任務檢查、整合檢查點，以及逐一核對子代理與任務的結果。 |
| 塔台 | 在工作區的各個 main 之間轉送工作；轉送車廂單。 | 不需要什麼：它只轉送，loop 在它轉送去的 session 裡跑。 |
| 整合員（`integ <project>`） | 收下並安排車廂，請塔台開列車。 | `integrating` skill 的 `receive-car` playbook。 |
| 列車（`train <code>`） | 為一班列車開的獨立 session。 | `integrating` 與 `deploying` skill 的步驟。 |

<details>
<summary>兩者怎麼配合</summary>

main 的種類（`coordinator`、`integrator`、`standing`）是 pi-straw-boss 的概念；anchorloop 沒有種類，每個 session 都跑同一條循環規則。

兩個套件在三個地方相接：計畫寫下的 todo 清單（它的欄位綁定 `coordinating` 的 seam）、讓 `integrating` 與 `deploying` 成為列車流程的 merge-train 契約，以及交接帶著的接續筆記。

</details>

## 協調者的計畫

協調者為每項任務寫一個 todo，並在派工前定好 `check`。
以該 todo 啟動子代理時，這道檢查會一併交給子代理。
子代理跑自己的 anchor；協調者負責計畫留給自己的檢查，例如在整合後的程式樹上做一次完整建置。

<!-- 圖：pi-straw-boss 的 prompts/planning.md（todo check、checkpoint、item）；anchorloop 的 skills/coordinating/SKILL.md 與 skills/anchorloop/SKILL.md（Review、Delegation）。 -->

```mermaid
flowchart TD
  plan["每項任務一個 todo<br/>各有檢查"] -->|"交代任務檢查"| worker["子代理跑自己的 anchor"]
  worker -->|"差異與驗證紀錄"| verify["協調者核對結果"]
  verify -->|"多項任務整合時"| join["在整合結果上跑檢查"]
  verify -->|"循環規則要求審查"| review["一位沒看過<br/>這次改動的審查員"]
  review -->|"P0 或 P1：縮小範圍複查"| worker
```

<details>
<summary>雙方各寫什麼</summary>

anchorloop 的 `coordinating` skill 說明怎麼規劃；pi-straw-boss 的規劃指令提供 todo 欄位：`subject`、`owner`、`description`、`blockedBy`、`graph`、`check`、`points` 與 `metadata.checkpoint`。
pi-todo-ledger 為綁定分支的 todo 記錄實際執行的驗證，也認列以該 todo 啟動的子代理所做的合格執行。
收尾守門優先讀 todo 的結構化 `check`，只有沒寫 `check` 才查舊欄位，例如 `metadata.anchor`；協調者若在子代理負責該 todo 期間另做改動，依協調者自己工作階段的 anchor 判斷。
完整的優先順序與適用範圍見[收尾守門參考](/anchorloop/zh-tw/reference/how-it-works/the-close-guard/)。

協調者讀各子代理的改動差異，並核對 ledger 的驗證紀錄；只有子代理的回報還不夠。
如果 todo 要求的檢查已在接收的提交上通過，且 ledger 認列，就不用因為換了工作階段而重跑。
提交有變動時，依[重跑規則](/anchorloop/zh-tw/guide/concepts/#anchor)處理。
多項任務整合後，在整合結果上跑檢查點自己的檢查。
每份計畫都須核對所有任務與子代理的結果；[逐項查證](/anchorloop/zh-tw/guide/skills/)則是計畫明定需要時才用的 playbook。

</details>

## 一班合併列車，從頭到尾

pi-straw-boss 搬運車廂，並告訴協調者它的下場；anchorloop 提供決定下場的流程。
協調者要等 git 顯示改動已在整合 ref 裡，才算它已併入。

<!-- 圖：~/projects/pi-straw-boss 的 site guide/merge-train.md 與 prompts/main.md、integrator.md、train.md；anchorloop 的 skills/integrating（receive-car、train）、skills/deploying。 -->

```mermaid
sequenceDiagram
  participant C as 協調者
  participant T as 塔台
  participant I as 整合員
  participant R as 列車
  participant G as git ref
  C->>C: 做完 Light checks、<br/>review 與驗收，寫車廂單
  C->>T: call_tower why shared，車廂單
  T->>I: 轉送車廂單
  I->>I: receive-car：train check，auth 涵蓋 strict 目標
  I-->>C: sb 通知：received 或 returned
  I->>T: 請求開一班列車
  T->>R: 開出列車 session
  R->>R: integrating 的各步驟，<br/>從 Train assembly<br/>到 Post-merge，<br/>再 deploying
  R-->>C: sb 通知：landed 或 dropped
  R->>G: merge 讓整合 ref 前進
  C->>G: 協調者從 git 讀出併入
```

<details>
<summary>雙方的步驟</summary>

- 協調者依 `receive-car` 第 1 步建立車廂單（沒有 P0 或 P1 的 review、工人對最終 head 的風險申報、針對該改動的行為測試、專案 skill 的 `Light checks`、app 要求的驗收），用 `call_tower` `why: shared` 送出，然後等 sb 的車廂通知。
- 塔台把車廂單轉送給專案唯一的整合員，沒有整合員在跑時就開一個。
- 整合員在收件時檢查每個主張（`train check`，以及 `auth` 涵蓋每個 `strict` 目標），並用 `train_car` 設定每節車廂的下場；通知由 sb server 送出。
- 列車跑 `integrating` 的 `Train assembly`、review、`Full gates`、`Merge` 與 `Post-merge`，stages 有寫的話再跑 `deploying`。它從不等人。
- 車廂的通知是 received、returned、dropped 或 landed 之一。協調者先在 git 確認 landed 那則（`git merge-base --is-ancestor`，或 patch id 相同），再關票。

</details>

## pi-straw-boss 綁定什麼

pi-straw-boss 在 prompt 裡綁定下列 seam。評級參考指令和各級對應的路徑由專案 skill 提供。
專案什麼都沒綁時，用 anchorloop 的預設：session 自己當 owner，並詢問使用者。

| Seam | pi-straw-boss 的綁定 |
| --- | --- |
| Handoff route | 寄件者用 `call_tower` `why: shared` 送出車廂單；塔台轉送給專案的整合員；sb server 把每則車廂通知送給車廂單的 `coordinator`；列車用 `train_car` 設定每個狀態。 |
| Batch owner | 專案唯一的整合員安排列車；每班出發的列車在塔台開的 `train` session 裡執行，放在 `~/.herdr/worktrees/<repo>/train-<code>`。 |
| Approval | boss。寄件者把 boss 的話引述在 `auth`，整合員依 `auth` 涵蓋的 `strict` 目標替車廂分組。 |
| Record | sb 狀態目錄下的 `trains/<project>/<app>.json`（整合員的索引），以及每班列車一個檔案。 |
| Escalation route | `call_tower`：`blocked`、當作 `milestone` 的 `idle`，以及整合員自己啟動的部署，用 `shared` 並指名目標。 |
| Settings | `apps.json` 的 `integration` 欄位：`base`、`skill`、`stages`、`targets`、`accept`、`minCars`、`budget`、`maxHeavy`、`maxCars`、`maxWaitMin`、`maxTrains`。 |
| Step runner | 每個步驟是帶 `metadata.sb` 的 todo；執行指令的步驟以 sb 包起來的 `MonitorCreate` 執行。 |

<details>
<summary>merge-train 契約</summary>

pi-straw-boss 檢查 pi 載入的兩個 skill 是否各在 frontmatter 宣告 `merge-train-contract: "1"`；沒宣告之前，列車與整合員會改動東西的 `todo` 與 `MonitorCreate` 呼叫都會被拒絕。
pi-anchorloop 從 2.16.3 起宣告版本 1。更早的版本沒有這項宣告，pi-straw-boss 會拒絕。
[契約](https://wayne930242.github.io/pi-straw-boss/docs/zh-tw/guide/merge-train/#合併火車契約)列出版本 1 的完整假設。

</details>

## 輪替長壽的 session

連續跑好幾天的 main 透過接續筆記交接，讓下一個 session 從 anchor 和這輪已證明的事開始。

<details>
<summary>交接</summary>

`pause` playbook 提交一個 `wip:`，並寫 `scratch/resume-<task-slug>.md`：意圖、anchor、各 unit 的狀態、下一步與注意事項。
新 session 依 `pickup` playbook：重述 anchor，筆記顯示已完成的事不重做，回報完成前在真正的產出物上驗證繼承來的主張。

</details>
