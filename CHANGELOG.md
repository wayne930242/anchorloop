# Changelog

## 3.24.0

When pi has `tool_search`, it loads `scoped_check` on request or when the agent reads the `solid-loop` skill.

pi 有 `tool_search` 時，代理程式搜尋 `scoped_check` 或讀取 `solid-loop` 技能才會載入這項工具。

## 3.15.1

The close guard now reads `todo/delta-v1` changes between full `todo/v1` snapshots, so it can tell which task was in progress when a file changed.
It still uses the same rules to decide when to show a reminder.

結案檢查現在會讀取兩份 `todo/v1` 快照之間的 `todo/delta-v1` 變更，辨認修改檔案時正在進行的待辦。
提醒條件不變。
