# Changelog

## 3.28.0

Lighter: on each coding task the agent reads about a third less, and the loop has four steps: state the check, act, verify, review.
Before writing code it looks for the place the change belongs to, reuses what the project has, and follows a new option or route to everywhere its nearest sibling is declared, validated, registered, documented and tested.
Tests are to be few and plain: one test proves one behavior through the public entry.
Removed, because nearly nobody opened them: the per-finding verification script, the explain, compare, bootstrap and PR description playbooks, and the ADR and context formats.
In two paired runs over 51 tasks of open-source projects it passed as many as 3.27.4, and a blind comparison of the patches showed no clear difference in overall quality.

更輕：每件寫程式的工作，代理要讀的說明少了約三成，流程剩四步：先定檢查方式、動手、驗證、審查。
寫程式前，代理會先找這個改動該放在哪裡，沿用專案已有的東西；新增選項或路由時，會找出最像的那一個在哪裡宣告、檢查、註冊、寫進文件和測試，逐一補上。
測試要少而直接：一個測試從公開的入口證明一件事。
移除幾乎沒人打開的內容：逐項查證的腳本、解釋、比較、初始建置和 PR 說明的流程，以及架構決策和領域詞彙的格式檔。
兩輪對照實測共 51 個開源專案的任務，通過數和 3.27.4 相當；不看來源比較兩版寫的程式，整體品質看不出明顯差別。

## 3.27.4

When you complain or ask why something went wrong, the agent now looks for the cause first, its own work included, and answers with the cause and the evidence instead of an apology.

你抱怨或問「為什麼會這樣」時，代理現在會先查原因，也查自己做過的事，回答的是原因和證據，不是道歉。

## 3.27.3

Small tasks of one repository that are open or next in line now share one review, one run of the project's full checks, at most one PR, and one release.
A CI run that a push or a PR starts counts as that run, so a small change no longer opens a PR of its own just to be tested again.

同一個專案裡正在做或接著要做的小工作，現在共用一次審查、一次完整檢查、最多一個 PR 和一次發佈。
推送或開 PR 時自動跑的檢查就算那一次，小改動不再為了多測一遍而各開一個 PR。

## 3.27.2

UAT now checks only the changed screens by default, which costs far less.
An agent tries the product like an ordinary person only when the change is a complex new design or you ask for it, and with one purpose instead of up to three.
The check of the screens also makes the most likely slip on each changed form, to see whether the message helps.

UAT 預設只檢查改到的畫面，用量少很多。
只有複雜的新設計，或你要求時，才會由代理像一般人一樣實際使用，而且只測一個目的，不再是一到三個。
檢查畫面時，也會在每張改到的表單先犯一次最常見的錯，看看訊息有沒有幫助。

## 3.27.1

The acceptance page shows only the final screens, without the rounds of fixes before it, and the check of the screens covers the phone layout again.
An agent trying the product stops where a person would give up, and reports only what got in the way of its purpose.

驗收頁只放最後的畫面，不再列出之前修改的過程；檢查畫面時也恢復看手機版。
實際使用產品的代理，會在一般人放棄的地方停下來，也只回報妨礙它達成目的的問題。

## 3.27.0

Acceptance testing now starts with agents that use the product as an ordinary person would, each with one everyday intent, and grade what they hit as UX P0, P1 or P2.
Their P0 and P1 findings are fixed before the acceptance page opens; a design question the agents cannot settle comes to you with both reasons.
You can also ask how usable a product is with no change to accept: "try it like a real person".

驗收前，代理會先帶著一般人的日常目的實際使用產品，把遇到的問題分成 UX P0、P1、P2。
P0 和 P1 都修完才開驗收頁；代理之間無法決定的設計問題，會附上兩邊的理由問你。
沒有要驗收的改動時，也可以直接請代理「像人一樣用用看」，看產品好不好用。

## 3.26.0

- The `SKILL.md` check reports a description over 300 characters, in the session that writes it and in `validate_all.py`; `coding` and `coordinating` now fit.
- `validate_all.py` checks the skills of a checkout below a hidden folder, such as `~/.herdr/worktrees`, which it passed over without a word.

## 3.25.1

The check at the end of a turn reads only what is new in the conversation, so long sessions use much less processor time.

每一輪結束時的檢查只讀對話裡新增的部分，長對話因此少用很多處理器時間。

## 3.25.0

Agents now keep a taste log: the looks, wording and other design choices the person did not specify, each with its reason and the alternatives weighed.
Design work, feature work and acceptance hand over at most seven, the ones likeliest to be overturned first.
A fix that follows a person's comment also says how the comment was read and what else it changed.

代理現在會記下「使用者沒指定、由代理決定」的外觀、用字和其他設計選擇，附上理由和考慮過的做法。
設計、功能開發和驗收交件時最多列七項，最可能想改的排在前面。
依使用者的意見修改時，也會說明怎麼理解那句意見，以及另外改了什麼。

## 3.24.0

When pi has `tool_search`, it loads `scoped_check` on request or when the agent reads the `solid-loop` skill.

pi 有 `tool_search` 時，代理程式搜尋 `scoped_check` 或讀取 `solid-loop` 技能才會載入這項工具。

## 3.15.1

The close guard now reads `todo/delta-v1` changes between full `todo/v1` snapshots, so it can tell which task was in progress when a file changed.
It still uses the same rules to decide when to show a reminder.

結案檢查現在會讀取兩份 `todo/v1` 快照之間的 `todo/delta-v1` 變更，辨認修改檔案時正在進行的待辦。
提醒條件不變。
