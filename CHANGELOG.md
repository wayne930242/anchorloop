# Changelog

## Unreleased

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
