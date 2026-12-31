---
title: Skill
description: skill 樹、每個入口 skill 的 anchor 與 playbook，以及它們呼叫的共用 skill。
---

每一種主要任務都從自己的 skill 進來，選一本 playbook，然後跑同一個循環。
`anchorloop` 放每一種任務都成立的做法；每個入口 skill 寫出這類任務的 anchor，並列出自己的 playbook。

## Skill 樹

```text
anchorloop            循環卡 · playbook：autonomous-run、pause、pickup
├─ answering        explain · compare
├─ investigating    research · diagnose
├─ inspecting       diff-review · qa-release
├─ coding           bug-fix · feature · refactoring · perf · prototype · registered-flow · state-model · testing · property-check（+ Mini SDD）
├─ coordinating     graph · plan · checkpoints · briefs · accept · insert（+ seams、選用的逐項查證）
├─ integrating      receive-car · train · urgent-car（+ seams）
├─ deploying        deploy · rollback
├─ writing          draft · tighten · comments · pr-description
├─ visual-designing compare · refine · motion（+ canvases、量測腳本）
└─ solid-loop       apply-friction · author-skill · bootstrap · write-guard
共用                grilling · domain-modeling · human-feedback (uat · uat-like-human) · agent-terse
```

這棵樹列出有哪些入口 skill，以及各自擁有的 playbook。入口 skill 也會在固定的地方互相呼叫，或呼叫共用 skill：

<!-- 圖：coding/SKILL.md、writing/playbooks/draft.md、grilling/SKILL.md、visual-designing/SKILL.md、human-feedback/SKILL.md、anchorloop/SKILL.md、coordinating/SKILL.md 與 integrating/playbooks/train.md 裡找得到的相互引用。 -->

```mermaid
flowchart LR
  loop["anchorloop<br/>每個入口 skill 都跑它的循環"]
  loop -.->|"friction"| solid["solid-loop"]
  loop -.->|"brief"| terse["agent-terse"]
  coordinating -.->|"brief"| terse
  coordinating -.->|"交接：car slip"| integrating
  integrating -->|"deploy 階段"| deploying
  integrating -.->|"列車 review"| inspecting
  coding -.->|"先寫 spec：decide"| grilling
  writing -.->|"draft"| grilling
  grilling -.-> domain["domain-modeling"]
  visual["visual-designing"] -.->|"複查頁"| feedback["human-feedback"]
  coordinating -->|"新增畫面或變更版面"| visual
  visual -->|"已核准的畫面稿"| coding
  feedback -.->|"friction"| solid
```

## 入口 skill

入口 skill 的 anchor 是這類任務要通過的檢查。
每本 playbook 有一行擁有權說明、編號步驟，以及一行 `Reply:` 規定最後的回報要包含什麼。

| Skill | Anchor | Playbook |
| --- | --- | --- |
| `coding` | 驗證改動檔案的測試，加上專案的快速全樹檢查。改到共用程式碼時，也驗證其呼叫端。 | `bug-fix`、`feature`、`refactoring`、`perf`、`prototype`、`registered-flow`、`state-model`、`testing`、`property-check` |
| `investigating` | 精確的問題與它的完成界線：已回答，或精確指出缺少的證據。 | `research`、`diagnose` |
| `inspecting` | 範圍內每一項都有結論與證據。 | `diff-review`、`qa-release` |
| `answering` | 每個重要主張都附出處與證據等級。 | `explain`、`compare` |
| `writing` | 一位沒有對話脈絡的讀者：全新的 subagent 能說出這段文字要讀者做什麼。 | `draft`、`tighten`、`comments`、`pr-description` |
| `visual-designing` | 由人查看畫面稿，記下 `visual` 通過與否。通過後，實作者依交接的路徑取得核准稿。 | `compare`、`refine`、`motion` |
| `coordinating` | 計畫關閉：每項任務都達到承諾的結果，或列為受阻、撤下；每個檢查點的 anchor 都在它接收的程式樹上通過；每個子代理都記明是已完成、已換人，還是已撤下。 | `verification`（選用）；宿主綁定的六個 seam |
| `integrating` | 合併的提交須有通過的完整關卡和無 P0、P1 的審查，可依[重切判定為 `same` 的規則](/anchorloop/zh-tw/guide/merge-train/)沿用結果。逐節引用核准原話。 | `receive-car`、`train`、`urgent-car` |
| `deploying` | 每個目標都在跑已發出的版本，從目標讀出，並附核准的引述。 | `deploy`、`rollback` |
| `solid-loop` | 驗證器乾淨，且每個編輯過的段落都通過 no-op 測試。 | `apply-friction`、`author-skill`、`bootstrap`、`write-guard` |

<details>
<summary>`coding`：要審查的改動先寫前提，要先寫 spec 時用 Mini SDD</summary>

循環要送審的改動，在第一次編輯前寫下三到五條前提，由 reviewer 逐條拿程式碼驗證。
使用者要 spec，或使用者自己決定的取捨卡住設計時，`coding` 依 `MINI-SDD.md`：一個 `docs/specs/<日期>-<slug>/` 資料夾，放 `decision.md`、`spec.md`、`design.md` 與 `verification.md`，spec 要等使用者核准才能做任何 production 修改。
`registered-flow` playbook 把一筆紀錄的狀態轉移集中登記在一份定義裡：只有一個地方能寫狀態，流程圖與測試都從定義產生，定義以外的寫入會讓檢查失敗。
`state-model` playbook 把規則取決於多個參與者的重試、重啟或逾時如何交錯的流程，當成 TLA+ 模型檢查，找到的 bug 路徑變成會失敗的測試；它要花改動本身兩到三倍的 token，所以 `coding` 在設計檢查點提出、使用者同意才跑。

用 `testing` 讓測試保持精簡：一個行為只證明一次，放在抓得到錯的最低一層；平常只跑受影響的測試，每次發版或每班列車的關卡只跑一次，大型測試只在發中版號以上時才跑；要刪測試，先證明另一個測試抓得到同樣的錯。覆蓋率不是目標，也不當關卡。它偏好小而能快速退回的發版，不靠加長關卡：只有退不回來的改動才需要先多做驗證。

規則已談定時，用 `property-check` 產生測試輸入或執行可重播的帶種子模擬，驗證實際程式是否遵守規則。

</details>

<details>
<summary>`coordinating`：每收到一項發現就查證</summary>

每份協調計畫都須核對任務、子代理和檢查點的結果。
計畫明定要廣泛搜尋，且每項發現都要由獨立人選找反例時，才採用[逐項查證][verification]。
先固定查證的版本，列出所有搜尋範圍，包括預期找不到問題的範圍。
每有一項新的主張，就交給沒參與搜尋的查證者；其他搜尋可以繼續。

取得儲存庫後，在 `skills/coordinating` 下執行：

```sh
node scripts/verify.mjs < references/verification.json
```

兩次搜尋都回報同一個引號欄位問題，所以 `ready` 只列一次 `quoted`，另列出空欄位問題 `empty`。
尚未執行的匯出搜尋 `csv-export` 仍列在 `gaps.sources`。
Playbook 示範如何在暫用副本加上 `quoted` 的反例再跑一次：`ready` 只剩 `empty`，`gaps.sources` 仍列出尚未執行的匯出搜尋。
輔助腳本只讀一項任務的快照，列出查證範圍、證據位置、總耗時，以及工時、等待時間和預估費用的加總，並標出缺少的數字。
腳本不替 ledger 記錄驗證執行，也不能核准改動；整合後的檢查、必要的審查與最後關卡照常執行。

[verification]: https://github.com/wayne930242/anchorloop/blob/master/skills/coordinating/playbooks/verification.md

</details>

<details>
<summary>`visual-designing`：把畫面畫成 SVG，量測、再複查</summary>

這個 skill 讓 agent 用手寫 SVG 畫 UI 比稿、原生 app 或網頁畫面，以及純視覺作品。
驅動 `agent-browser` 的腳本（Node）量測文字溢出、重疊、過小的觸控目標與狀態圖層位移。
畫面先轉成 PNG 讓 agent 自己檢查，再用 `show_doc` 的複查頁交給人挑方向或逐張確認。
流程拆成多張畫面，轉場和載入狀態畫成循環播放的動畫 SVG。

</details>

## 共用 skill

入口 skill 在任務需要時呼叫它們：

- `grilling` 處理使用者要做的決定：分輪提出編號問題，每題附建議答案。
- `domain-modeling` 對齊使用者的用語、專案的詞彙表與程式碼，並記錄術語和 ADR。
- `human-feedback` 把人對成品的反應變成有證據的根因，也跑 UAT：agent 檢查改到的畫面；複雜的新設計，或你要求時，再由另一個 agent 帶著一般人的意圖實際使用。P0 和 P1 都修完才開複查頁給人看。
- `agent-terse` 處理只給 agent 讀的文字：任務 brief、回報、agent 之間的訊息。

## 生命週期 playbook

`anchorloop` 有三本包在入口 playbook 外面的生命週期 playbook：

- `autonomous-run`：使用者離開，執行自己朝一個判準推進。
- `pause`：明確的暫停、離線、重啟，或即將壓縮 context。
- `pickup`：接手或繼續前一輪的工作。
