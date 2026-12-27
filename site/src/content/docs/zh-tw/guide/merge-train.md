---
title: 合併列車與部署
description: 審過的 branch 怎麼併成一班列車進入共用 branch、列車怎麼部署，以及 host 或專案要綁定什麼。
---

幾位作者審過的 branch（車廂）併成一班列車進入共用的整合 branch：一次組裝、一次審查合成的結果、一次完整 gate、一次合併。
每位作者自己的 gate 保持輕量，因為每節車廂都跑一次完整測試，是在列車會再跑一次的程式碼上重複同樣的時間。
`integrating` 與 `deploying` 兩個 skill 放通用流程，適用任何專案；具體的檢查由專案自己的 skill 提供。

## 一班列車，從頭到尾

<!-- 圖：skills/integrating/SKILL.md（Stages、After the train）與它的 playbook receive-car.md、train.md，以及 skills/deploying/playbooks/deploy.md、rollback.md。 -->

```mermaid
flowchart TD
  slip["車廂單<br/>review、輕量檢查、<br/>風險申報、auth 內有核准者原話"] --> recv["receive-car<br/>owner 逐項檢查每個主張"]
  recv -->|"欄位缺漏或不實"| back["退回作者"]
  recv --> depart["發車<br/>車道空出、Load 允許、<br/>pipeline 不是紅的"]
  depart --> assemble["組裝 train/code<br/>逐節 merge --no-ff，<br/>再跑 Train assembly"]
  assemble --> review["對組裝結果做<br/>全新 context 的 review"]
  review --> gates["完整 gate，每班只跑一次"]
  gates -->|"紅燈：丟掉肇事的車廂"| assemble
  gates -->|"綠燈"| merge["push pre-dev/code，<br/>Merge、Post-merge"]
  merge --> deploy["宣告了 deploy 階段時<br/>逐目標：dry run、部署、Deploy verify"]
  deploy -->|"某個目標失敗"| rollback["rollback"]
  merge --> landed["通知各個協調者：已併入"]
  deploy --> landed
```

<details>
<summary>每個方塊背後的步驟</summary>

- **車廂單。** 車廂要附完整的單才能進來：票號、branch、head SHA、review 結論、輕量檢查、migration、車道、部署目標、`departs` 那一行、驗收證據，以及 `auth` 裡核准者的原話；另可用 `then:` 寫出作者在併入後還要做的事，一步一行。設有 `budget` 時，車廂單還要附上工人對該 head 的 `risk:` 申報。審查後若有新 commit，協調者須補申報，並寫明功能擴大之處。整合員核對申報，不替車廂評級；重搭的車廂調高一級，記在列車紀錄。不論走哪個車道，純測試修正的協調者讀完整份改動、記下相關測試修正前失敗與修正後通過的結果，就能送車。改動限於只供測試使用的檔案，各項斷言維持原來的檢驗內容與強度。
- **發車。** 同一 app 的車道空出就發車，仍須符合每節車廂的 `departs`、`Load`，且 pipeline 不是紅燈。`maxWaitMin` 設為 0 時，只有一節也能立刻發車。未設 `budget` 時，按到達順序取就緒車廂，最多 `maxCars` 節（預設 4）。設有 `budget` 時，`maxCars` 預設為 32。先從就緒車廂取到 `minCars`（預設 4）；超額的重車只有在換成後到的非重車仍能湊足下限時才換。達到下限後，跳過會超出 `maxHeavy` 的重車，按到達順序加掛；第一節會超出 `budget` 的車廂就停（輕 1 點、中 2 點、重 4 點）。
- **組裝。** 在本機 `train/<code>` 上從最新的 base 出發，依到達順序逐節 `--no-ff` merge。單純的衝突自己解決並記錄；語意衝突退回給較晚的那一節。
- **Review 與 gate。** 審查車廂之間的交互作用、衝突解法與 migration 順序。扣除測試和產生檔後，約 2,000 行以內交給一位新審查員；超過就按共用檔案或模組分組，再加一位審查共用介面。所有人都讀同一個 head。純測試修正若以 `review: author's read (test-only)` 送車，審查員也會讀該車廂的完整改動，不符純測試條件就退回。接著每班只跑一次 `Full gates`。亮紅燈時，以車廂數的 log₂ 向上取整作為二分排查的輪數上限，找出肇事車廂後用其餘的重新組裝。
- **合併。** gate 全綠之後才 push `pre-dev/<code>`。預設情況下，列車從組裝到 `Full gates` 結束為止占用該 app 的車道，合併與部署不占用。前一班合併或部署時，下一班可以先組裝、先審查。前一班合併進 base 後，從新 base 重切；沒出現新衝突就只審差異，並在重切後的 head 跑 `Full gates`。若有部署階段，等前一班的 `Deploy verify` 通過才合併。
  - **堆疊列車。** 設定 `integration.overlap: 1` 後，前一班已可合併但還沒合併時，下一班就能從它的 head 組裝、審查並跑 `Full gates`，一次只疊一班。
    下一班占用車道直到重切完成：前一班合併後，在 `run` 步驟抓取最新的 base，用 `git merge --no-ff` 把它合進堆疊列車的 head，重切通過後才能 push `pre-dev/<code>`。
    排除 `recutIgnore` 後，只有判定為 `same` 的檔案樹能沿用 gate 和審查結果；否則要重跑 gate 並審查差異。
    堆疊失效時，從 base 開新一輪。
- **新 head 要複驗。** 除了重切結果為 `same` 的例外，撤下或還原車廂後，須在新 head 重新組裝並審查差異。
  在新 head 重跑 `Full gates`，涵蓋自上次通過以來的改動；上次失敗或未跑完的關卡，也要補跑失敗與尚未執行的測試。
- **急件車廂。** 核准者明說「先上」、上線目標的 P0 修正，以及修復整合 branch 紅燈的 fix-forward 車廂，都可以插隊。急件仍須經過審查與檢查。

</details>

## 部署

一次部署把列車上每節車廂一起送出去，而有人依賴的目標會立刻吃到改動。
順序、核准與驗證都逐目標進行，因為一個目標成功，說明不了下一個。

目標跑的是已發出的版本才算完成，要用專案 skill 的 `Deploy verify` 從目標讀出來。
job 綠燈、請求被接受，或 monitor 結束，都不算完成。

<details>
<summary>部署規則與 rollback</summary>

- `rsync --delete` 之前，先列出目標上的 runtime 檔案，確認每一個都已排除。
- 任何部署之前，專案的關卡都要通過，大型測試只在中版號以上才跑；在列車裡，合併後 head 上的 `Full gates` 就是那次測試。
- 在 production 與其他上線中的目標，先跑 dry run（Ansible 的 `--check` 或該工具的對應功能）並讀它預計做什麼。
- 破壞性的同步之前，先確認目標目錄存在且不是空的。
- 每個目標同一時間只有一班列車：後一班要等前一班在那裡通過 `Deploy verify`。
- 目標依設定是 `auto` 或 `strict`（沒列出的是 `strict`）。`auto` 的目標接每一班列車；`strict` 的只接 `auth` 指名它的車廂，在收件時檢查，所以列車從不發問。
- 失敗的目標交給 `rollback`：讀它的狀態、依 `Deploy` 的寫法 rollback、驗證它跑的是前一個版本、把車廂當作紅燈退回，並把每個目標的版本記進帳本。
- 併入後的 revert 要自成一班列車，走過 review、gate、merge 與 deploy。

</details>

## host 或專案要綁定什麼

`integrating` 與 `deploying` 留了八個空位，稱為 seam，由 host 或專案決定由誰、在哪裡、怎麼做。
沒綁定的 seam 用預設：session 自己當 batch owner 與記錄者，合併到共用 branch 或部署到未標 `auto` 的目標前，先問使用者。

| Seam | 決定什麼 |
| --- | --- |
| Handoff route | 車廂單怎麼送到 batch owner，答覆怎麼回來，以及車廂落地後誰關票。 |
| Batch owner | 誰組裝、跑 gate、合併與部署，以及它的 worktree 放在哪裡。 |
| Approval | 誰核准合併，以及每個部署目標。 |
| Record | 帳本放在哪裡。 |
| Escalation route | `blocked`、`idle` 與部署公告送到哪裡。 |
| Settings | 整合 branch、階段、目標與門檻。 |
| Risk rating | 專案 skill 可提供評級參考指令與各級對應的路徑。 |
| Step runner | 步驟怎麼記錄，以及執行指令的步驟怎麼啟動與回報。 |

host 在 session 指令裡用一段 `## Seam bindings` 綁定它們，每個 seam 一行；專案的指令也可以放一段，同一個 seam 以 session 的那一行為準。
綁定的機制 session 碰不到時，那是一個 blocker，要透過 escalation route 回報。

<details>
<summary>專案 skill 的標題</summary>

專案自己的 skill 放每一項具體檢查，靠下面這些原樣寫出的標題找到。
`Light checks`、`Full gates` 與 `Merge` 是必備的，宣告的每個階段所需的標題也是。
缺一個時，owner 不發車並升級為 `blocked`，因為猜出來的段落會跑沒人選過的檢查。

| 標題 | 內容 |
| --- | --- |
| `Light checks` | 交接前要跑的檢查，以及怎麼回報。 |
| `Train assembly` | 車廂合併之後、gate 之前的專案步驟，例如 migration 重新排序。 |
| `Full gates` | 每班都跑的檢查、只在中版號以上才跑的大型測試、紅燈時怎麼找出肇事的車廂，以及哪些失敗可以當成 flake 重跑。 |
| `Merge` | 列車怎麼進入整合 branch。 |
| `Post-merge` | 合併後要盯什麼，以及關票的步驟。 |
| `Deploy` | `deploy` 階段：列車怎麼到達每個目標、順序，以及失敗的目標怎麼 rollback。 |
| `Deploy verify` | `deploy` 階段：什麼能證明目標跑的是這班列車的版本。 |
| `Acceptance` | 哪些種類的 `accept` 適用於哪些車廂，以及各在哪裡執行。owner 不執行它。 |
| `Urgent lane` | 選用：車廂什麼時候可以插隊。 |
| `Load` | 選用：專案的鎖名稱與負載門檻。 |

設定的 key 有 `base`、`stages`（`merge` 在前，之後可加 `deploy`）、`accept`、`targets`（各為 `auto` 或 `strict`）、`minCars`、`budget`、`maxHeavy`、`maxCars`、`maxWaitMin`、`maxTrains` 與 `skill`。

</details>

## 列車之後

車廂沒有剩下的階段時，會通知它的協調者：「landed in `<version>`, your commit is `<sha>`」。
Handoff route 可指定關票的人，例如工單的寫入者。預設由協調者關票；只有協調者的工作階段已結束，才由整合員代為關票。
佇列清空、也沒有階段在跑時，owner 升級為 `idle`，由 host 關閉它。
