# 協調者的入口技能 `coordinating`：設計稿

Status: proposed（草稿技能在分支 `feat/coordinator-entry`，未發版、未改版號）

## 結論

anchorloop 新增第十個入口技能 `coordinating`，給「自己不動手、把工作分給子代理」的那一方用：主代理（sb 的 coordinator）、規劃者，或任何會派工的 session。
它把 sb `prompts/planning.md` 裡與 sb 無關的規劃規則搬進 anchorloop：怎麼選工作圖、計畫每一項要寫什麼、檢查點放哪裡、brief 怎麼寫、子代理的結果怎麼收。
仿照 `integrating` 的接縫（seams）寫法，技能只講抽象的「計畫紀錄」「派工」「回報路徑」等六個接縫；sb 這類宿主在自己的檔案裡把接縫綁到 `todo` 欄位、`subagent`、`call_tower` 這些實際工具。
planning.md 從 59 行縮到約 46 行，字數從 5,057 降到約 2,800（含原樣保留的 train 段），只剩 sb 的綁定；技能本身不出現任何 sb 專有名稱，沒有 sb 的人也能用。

技能草稿：[`skills/coordinating/SKILL.md`](../../skills/coordinating/SKILL.md)，接縫說明：[`skills/coordinating/references/seams.md`](../../skills/coordinating/references/seams.md)。

## 技能做什麼

<!-- Diagram: skills/coordinating/SKILL.md sections 1–6 and Done, branch feat/coordinator-entry. -->

```mermaid
flowchart TD
  seams["讀接縫綁定<br/>沒綁的用預設"] --> graph["1. 選工作圖<br/>三種圖擇一"]
  graph --> plan["2. 寫計畫<br/>每單位一項，帶 anchor"]
  plan --> cp["3. 放檢查點<br/>join 與對外步驟之前"]
  cp --> brief["4. 下 brief、啟動<br/>依角色指定入口技能"]
  brief --> accept["5. 收結果<br/>看 diff，結果成立才完成"]
  accept -->|"還有工作"| brief
  accept --> done["收尾<br/>計畫關閉、worktree 移除"]
  insert["6. 老闆中途加單"] -.-> plan
```

技能的 anchor 是「計畫已關閉」：每一項都在承諾的結果上完成，或回報卡住、放棄；每個檢查點的 anchor 在它接收的那棵樹上通過；每個子代理都有交代（完成、被取代或放棄）。

幾個刻意的取捨：

- **不重複 anchorloop。** 何處必須設檢查點、何時要獨立審查、怎麼驗收子代理的成果（看 diff、綠燈要綁到被接收的 SHA）、追加工作交給新子代理，這些在 `anchorloop` 的 Delegation 與 Review 已有唯一一份；`coordinating` 只指過去，不再寫一次。
- **brief 的欄位交給 `agent-terse`。** goal、context、scope、others、constraints、acceptance 已在那裡；`coordinating` 只補協調者特有的四項：入口技能、`Anchor:` 行、自己保留的檢查點、停止條件，以及結尾那句「需要授權範圍外的決定就回報並停下」。
- **anchor 的四種輕重（testing、pseudo-human、human、adversarial review）** 原本只在 sb，現在搬進技能，因為它們與宿主無關。

## 技能宣告的接縫

和 `integrating` 用同一個 `## Seam bindings` 區塊；一行綁一個接縫，各技能只讀自己的接縫名稱。`Approval` 與 `Escalation route` 兩個名稱和 `integrating` 共用，一行同時綁兩個技能（見待決問題 5）。frontmatter 帶 `coordination-contract: "1"`，宿主可以檢查自己綁的是哪一版。

| 接縫 | 決定什麼 | 沒綁時的預設 | sb 的綁定（縮減後的 planning.md） |
|---|---|---|---|
| Plan record | 計畫放哪、每一部分寫進哪個欄位 | session 的 `todo`：`subject`、`owner`、`blockedBy`、`anchor`、`graph`、`metadata.checkpoint`、`metadata.waitsOn`／`until` | 同預設，另加 `points`、`description` 的格式與 JSON 範例 |
| Dispatch | 子代理怎麼帶角色與 brief 啟動、平行寫入者的 checkout 放哪、子代理怎麼綁到工作項 | session 的 subagent 工具；worktree 放在指示檔指定的根目錄，否則 git root 旁的 `<repo>-<branch>` | `subagent` 帶 `item`（自動加上 join anchor）；`~/.herdr/worktrees/<repo>/<branch>`；一個 app 一個 worker，負責人查 apps-config.md |
| Result route | 子代理的報告與提問怎麼回來、答覆怎麼送回去 | subagent 工具的結果訊息；要決定就把問題當報告結束，答覆交給新的子代理 | `caller_ping` 後停下，用 `subagent_resume` 回覆 |
| Approval | 誰決定使用者擁有的問題、誰授權對外步驟，原話怎麼進 brief | 使用者，用提問工具問，回覆原文引用進 brief | 老闆，用提問工具；共用 merge 與部署要引用老闆原話 |
| Capacity | 同時跑幾個子代理、每項工作算多少 | 同時 4 個，每項算 1 | `board_read` 的無人值守容量預算；`points` 預設 1，打 API 為主的算 0.25 |
| Escalation route | 卡住、里程碑、範圍外的工作往哪送 | 在回覆裡告訴使用者 | `call_tower`（`blocked`、`milestone`、`shared`、`route`）；範圍外的 worker、worktree、todo 由 sb 擋下 |

## sb 的 planning.md：縮減前後

只列行號與去向，不改 sb；實際修改是下一段工作。

| 行 | 縮減前的內容 | 去向 |
|---|---|---|
| 1 | `# Planning work` | 留，下一行改為「協調者跑 anchorloop 的 `coordinating`，本檔綁定它的接縫」 |
| 3–5 | §1 標題、「Pick the first match」 | 選法搬進技能；「it appears beside your kind」留（sb 的顯示） |
| 7–9 | 三種工作圖的定義 | 定義搬進技能；planning.md 留三個 `graph` 值，各帶半行提示，因為計畫提示的測試要求每個值以 `- <名稱>:` 列出，sb 的 `GRAPHS` 常數也照這三個名字檢查 |
| 11 | 審查是檢查點、不是圖 | 搬進技能 |
| 15 | 一項工作一個 todo | 「一個 todo」留作綁定，其餘搬走 |
| 17 | `subject` 與「幾種事實要分清楚」 | 欄位名留；「分清楚」那句搬進技能 |
| 18–19 | `owner`、`description` | 留（欄位綁定） |
| 20 | `blockedBy`、容量預算、「只在真依賴才串行」 | 欄位與容量那句留；串行規則搬進技能 |
| 21–22 | `graph`、`anchor`、`points`、`metadata.checkpoint` | 留 |
| 24–27 | JSON 範例、Defer | 留（sb 的計畫提示會裁掉這些，裁切清單依賴它們存在） |
| 29–36 | §3 anchor 四種輕重 | 搬進技能；merge train 的指向留在 integration 區塊 |
| 38–40 | 必要檢查點、放法、只認綁到樹的綠燈 | 刪（anchorloop 與技能已有）；「`item` 自動加 join anchor」留 |
| 42–44 | car slip 與 `train check` 指令 | 留（train 的綁定） |
| 46 | 何時找獨立審查者 | 刪（anchorloop Review） |
| 50 | 先讀 app 規則、不先問就派工、何時發問 | 搬進技能；「用提問工具」變成 Approval 綁定 |
| 52 | brief 內容、`item`、`caller_ping`、`subagent_resume` | brief 內容搬進技能；三個工具名留作 Dispatch 與 Result route |
| 54–56 | §5 標題；範圍內外怎麼處理 | 範圍內的作法搬進技能；sb 擋範圍外工作、`call_tower` `why: route` 留 |
| 57–58 | 安全停點、不打斷進行中的 worker | 搬進技能 |
| 59 | 一行告訴老闆插單去哪、`boss_rename` | 前半搬進技能；`boss_rename` 留 |

縮減後的 planning.md（提案全文，約 46 行）：

````markdown
# Planning work

Coordinators run anchorloop's `coordinating` skill. This file binds its seams for sb.

## 1. Name the graph

Set `graph` to the skill's graph name exactly, the first that fits; it appears beside your kind.

- **single-loop**: one task, for you or one subagent.
- **fan-out/fan-in**: independent branches, one join.
- **orchestrator-worker**: one worker per app task, with dependency edges.

## 2. Write the plan as todos

Plan record: one todo per task.

- `subject`: the promised outcome. `owner`: the subagent's name, or `self`.
- `description`: app, parallel writer's worktree branch, anchor and tester, exact artifact path for dependents.
- `blockedBy`: tasks supplying required output or landed changes. Run the rest within the unattended capacity budget.
- `graph`: exact section 1 name.
- `anchor`: the check. `points`: budget weight (boss or project rule; default 1, API-bound 0.25). `metadata.checkpoint`: `own` or checkpoint todo ID.

```json
{"subject":"Parser branch ready","anchor":"npm test","points":1,"metadata":{"checkpoint":"own"}}
```
- Defer: `metadata.until` (ISO) or `metadata.waitsOn` (person). Your monitor, loop, or `boss_watch` (until its first change) prevents stale notices.

## 3. Checkpoints

A checkpoint todo is `blockedBy` its contributors; `item` adds join anchors automatically.
<!-- integration -->
Car slip = handoff. (the current train-check paragraph, unchanged)
<!-- /integration -->

## 4. Seam bindings

- Dispatch: `subagent` with `item`; parallel writers in `~/.herdr/worktrees/<repo>/<branch>`; one worker per app task, owners from apps-config.md.
- Result route: a child calls `caller_ping` and stops; take it to the boss if needed and answer with `subagent_resume`.
- Approval: the boss, through the question tool; shared merges and deploys need the boss's words quoted.
- Capacity: `board_read`'s unattended capacity budget.
- Escalation route: `call_tower` with `why` `blocked`, `milestone`, `shared`, or `route`.

## 5. When the boss adds work mid-plan

- Outside your topic: once the tower records your topic, sb refuses its worker, worktree, or todo; while it is provisional, sb lets them through and tells you to ask the tower to confirm. Send outside work with `call_tower` `why: route`.
- Use `boss_rename` if the tab's focus changes.
````

sb 這邊連帶要動的地方（下一段工作，本分支不動）：

- `prompts/main.md` 第 2 行「Read planning.md (plans, anchors, briefs)」改成「跑 `coordinating`，planning.md 綁它的接縫」；第 2、3、13 行裡「一個 app 一個 worker、遵守 `blockedBy`、閒置就派工、完成才結 todo、失敗就回報被卡住的下游、收尾條件」都已在技能裡，刪掉；`boss_pair`、看板清空留下。
- `src/planhint.ts`：協調者沒填 `graph` 時，sb 從 planning.md 的 §1、§2 摘一段送回去，裁切清單要求那幾句話存在，測試要求三個圖名各成一行、所有欄位名都在；上面的提案都保留了，但 §1 的說明文字變了，比對原文的那項測試要照新文字重跑。插單時送的 §5 會只剩 sb 專有的兩行（見待決問題 1）。
- `tests/duty-prompts.test.ts` 的字數上限（main.md 加 planning.md 不超過 8,559 字）會因為縮減而寬鬆，上限照新量測值往下調。

## 角色對應的入口技能

| 角色 | 入口技能 | 說明 |
|---|---|---|
| worker | `coding`（程式）或 `writing`（文字） | 由協調者在 brief 裡依工作內容指定 |
| reviewer | `inspecting` | 已有審查角色契約時，契約管範圍與格式，技能只補 Standards 與 Spec 兩個面向 |
| scout | `investigating` | 證據分級照 `investigating` |
| main（sb 的 coordinator、standing） | `coordinating` | 新增 |
| planner | `coordinating`，寫完計畫就停 | brief 沒列，提案見待決問題 6 |

## 對 agent 的日常有什麼不同

- **主代理（coordinator）**：開始派工前載入 `coordinating`，規劃規則只讀這一份；planning.md 只用來查「這個 sb 用哪個欄位、哪個工具」。選圖、寫計畫、放檢查點、收結果的順序與現在相同，差別在規則有了一個不依賴 sb 的出處。
- **worker、reviewer、scout**：行為不變。brief 會多一行明寫入口技能，子代理不必再從描述猜要用哪個技能。
- **沒裝 sb 的人**：派工時也有一套完整的規劃程序，接縫全走預設：計畫寫在 `todo`、子代理用 session 的 subagent 工具、決定問使用者、卡住在回覆裡說。
- **sb 的計畫提示**：主代理沒填 `graph` 時仍會收到提示，內容變短，只剩 sb 的欄位。
- **close guard**：不變。它仍讀 todo 的 `anchor` 與 `Anchor:` 行，技能沒有新增任何程式。

## 接下來的工作（老闆核可後）

1. anchorloop：README 與 README.zh-TW 的技能樹加上 `coordinating`；文件站 `guide/skills.md`、`guide/with-straw-boss.md` 與兩頁的 zh-tw 版同步；`package.json` 與 `pyproject.toml` 升到 3.8.0。檢查：`uv run python hooks/validate_all.py .`、`uv run --with pytest pytest -q`、`cd site && npm run check && npm run build`。
2. anchorloop：依 solid-loop 的寫技能流程，在乾淨目錄讓模型分別在有、無這個技能時做同一個三工作的派工任務，比較計畫是否每項有 anchor、檢查點是否放在 join 與 merge 之前；結果記在 `docs/evals/`。
3. sb（另一個 repo，依第 1 項發版後的版本）：planning.md 縮減、main.md 指向技能、planhint 與測試更新、角色定義加上入口技能（依待決問題 2）。

## 待決問題

### 1. 插單時 sb 送什麼

老闆在 11/26 定下「sb 在派工當下送規則」：主代理插單時，sb 把 planning.md §5 原文送回去。§5 的通用作法搬進技能後，§5 只剩 sb 的兩行。

```options
- title: A. 提示改成「照 coordinating 的插單步驟」加上 sb 的兩行
  recommended: true
  body: 技能已在主代理的 context 裡，提示只需點名，規則仍只有一份。
  pros: ["規則只有一個出處", "提示更短"]
  cons: ["提示本身不再帶完整步驟，依賴技能已載入"]
- title: B. §5 保留完整原文
  body: planning.md 照舊把四條作法留著，sb 原樣送。
  pros: ["即時送出的規則最完整"]
  cons: ["同一套規則在兩個 repo 各一份，改一邊會漂移"]
- title: C. sb 從已安裝的 anchorloop 讀技能原文再送
  body: planhint 找到 coordinating 的 SKILL.md，摘 §6 送出。
  pros: ["完整且只有一份"]
  cons: ["sb 依賴 anchorloop 的檔案路徑與段落編號，跨套件耦合"]
```

### 2. 角色的入口技能綁在哪裡

```options
- title: A. reviewer、scout 寫在 sb 角色定義的 skills 欄；worker 由 brief 指定
  recommended: true
  body: reviewer 與 scout 的入口固定，worker 要看工作是程式或文字。
  pros: ["固定的自動載入", "worker 保有彈性"]
  cons: ["sb 角色檔要改"]
- title: B. 全部寫在 brief
  body: 協調者每次在 brief 寫入口技能。
  pros: ["sb 不用改角色檔"]
  cons: ["漏寫就退回靠描述猜"]
- title: C. 只寫在技能的對照表
  body: 宿主不綁，子代理自己看描述挑。
  pros: ["零改動"]
  cons: ["和現在一樣，沒有保證"]
```

### 3. sb 找不到 coordinating 時怎麼辦

merge train 缺 `integrating` 時 sb 會回報 blocked，因為猜出來的程序會亂 merge。規劃沒有這種風險，缺技能只會讓計畫變差。

```options
- title: A. 主代理啟動時提醒一次，指出要安裝的套件，照常運作
  recommended: true
  body: planning.md 的綁定仍可用，只是少了通用規則。
  pros: ["不會因為少一個技能整個 tab 停擺"]
  cons: ["沒裝的人規劃品質較差而不自知"]
- title: B. 比照 merge train，回報 blocked
  body: 檢查 coordination-contract，不符就停。
  pros: ["行為一致、強制安裝"]
  cons: ["沒有實際損害卻擋下所有派工"]
```

### 4. anchorloop 的 Delegation 段要不要瘦身

anchorloop 的 Delegation 段有幾句只對協調者有意義（brief 帶 `Anchor:`、看子代理的 diff、交代每個子代理、追加工作交給新子代理、移除 worktree 前的檢查）。

```options
- title: A. 保留在 anchorloop，coordinating 指過去
  recommended: true
  body: 任何入口技能都可能派一個 scout 或 reviewer，這些規則對它們也成立。
  pros: ["核心迴圈不動", "非協調者派工時也看得到"]
  cons: ["協調者要讀兩個地方"]
- title: B. 搬進 coordinating，anchorloop 只留一句指向
  body: 協調規則集中在一處。
  pros: ["協調者讀一份就夠"]
  cons: ["其他入口技能派子代理時少了這些規則"]
```

### 5. Approval 與 Escalation route 是否與 integrating 共用名稱

```options
- title: A. 共用：一行同時綁兩個技能
  recommended: true
  body: 授權 merge 的人就是決定計畫問題的人，兩者回報卡住也送同一處。
  pros: ["sb 只要寫一行", "不會兩邊綁到不同的人"]
  cons: ["sb 現有的 Approval 行只講 train，要改寫成涵蓋規劃決定"]
- title: B. 各自命名（如 Decision owner、Report route）
  body: 兩個技能的接縫完全獨立。
  pros: ["改一邊不影響另一邊"]
  cons: ["同一件事綁兩次，容易不一致"]
```

### 6. planner 角色用哪個入口

```options
- title: A. coordinating，寫完計畫（§1–§3）就停
  recommended: true
  body: planner 的產出就是工作圖、每項的 anchor 與檢查點，正好是技能的前三步。
  pros: ["計畫格式與協調者執行時一致"]
  cons: ["需要在技能或 planner 角色裡寫明停點"]
- title: B. coding 的 Spec first（Mini SDD）
  body: planner 先寫規格再拆工作。
  pros: ["適合需求本身還不清楚的工作"]
  cons: ["Mini SDD 不產生派工計畫，還要另外轉成工作項"]
```

```form
title: coordinating 設計決定
submit: 送出決定
questions:
  - name: q1
    label: 1. 插單時 sb 送什麼
    type: single
    choices:
      - {value: A, label: "A. 提示點名技能加 sb 兩行", recommended: true}
      - {value: B, label: "B. §5 保留完整原文"}
      - {value: C, label: "C. sb 讀技能原文"}
  - name: q2
    label: 2. 角色的入口技能綁在哪裡
    type: single
    choices:
      - {value: A, label: "A. reviewer、scout 寫在角色檔；worker 由 brief 指定", recommended: true}
      - {value: B, label: "B. 全部寫在 brief"}
      - {value: C, label: "C. 只寫在技能對照表"}
  - name: q3
    label: 3. sb 找不到 coordinating 時
    type: single
    choices:
      - {value: A, label: "A. 提醒一次，照常運作", recommended: true}
      - {value: B, label: "B. 回報 blocked"}
  - name: q4
    label: 4. anchorloop 的 Delegation 段
    type: single
    choices:
      - {value: A, label: "A. 保留，coordinating 指過去", recommended: true}
      - {value: B, label: "B. 搬進 coordinating"}
  - name: q5
    label: 5. Approval、Escalation route 名稱
    type: single
    choices:
      - {value: A, label: "A. 與 integrating 共用", recommended: true}
      - {value: B, label: "B. 各自命名"}
  - name: q6
    label: 6. planner 的入口
    type: single
    choices:
      - {value: A, label: "A. coordinating，寫完計畫就停", recommended: true}
      - {value: B, label: "B. coding 的 Spec first"}
  - name: approve
    label: 7. 其餘設計（技能內容、六個接縫、角色對照）是否核可
    type: single
    choices:
      - {value: yes, label: "核可，照接下來的工作進行", recommended: true}
      - {value: revise, label: "要修改（請在下方寫明）"}
```
