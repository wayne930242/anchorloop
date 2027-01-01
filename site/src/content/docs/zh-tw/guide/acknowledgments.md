---
title: 致謝
description: anchorloop 的 playbook 與規則改寫自哪些專案。
---

- Lauren Tan 的 [pstack](https://github.com/backnotprop/pstack)（MIT），鏡像 repo 的版本 `e44668c`，上游是 [cursor/plugins](https://github.com/cursor/plugins/tree/main/pstack)（2.8.0 的工程標準補充取自 cursor/plugins `c742dd6`）；以及 Michael Denyer 的移植版 [pstack-claude](https://github.com/michael-denyer/pstack-claude)（MIT）：依任務類型分的 playbook、生命週期 playbook、獨立審查前不放行的關卡、交接給新 subagent，以及證據分級；`state-model` playbook 改寫自 `statechart` skill（cursor/plugins `a5539b15`）。
- [google-research/harness2](https://github.com/google-research/harness2)（Apache-2.0），版本 `1cfe254`：solid-loop 的放置判斷、最便宜機制的順序，以及沒有前後對照就不寫成教訓。
- [mattpocock/skills](https://github.com/mattpocock/skills)（MIT）：grilling、domain-modeling、diff review、prototype playbook、feature playbook 的介面檢查，以及 `coding` 裡程式結構和測試預期值的規則。
- Dietrich Gebert 的 [Ponytail](https://github.com/DietrichGebert/ponytail)（MIT），版本 `c018488`：`coding` 選做法的順序，從不寫到只寫最少的新程式。
- [JuliusBrussee/caveman](https://github.com/JuliusBrussee/caveman)（Apache-2.0），revision `bad48a0`：`agent-terse` 的精簡寫法。
- [google/elephant-goldfish-model](https://github.com/google/elephant-goldfish-model)（Apache-2.0），版本 `a8380ab`：請沒看過規格的讀者檢查規格。
- HumanLayer 的 [show-me](https://github.com/humanlayer/skills/tree/main/plugins/show-me)（MIT）：`answering` 的呈現方式。

移植來的檔案在各自的頁尾註明出處。
