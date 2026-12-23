# Scoped checks for edits

A maintainer turns a correction into a check and the agent sees a fix only on a relevant edit.
Two packages can use the same file suffix without sharing a framework.

| Question | Answer | Basis | Status |
|---|---|---|---|
| Who selects sources? | Use pi-layers for trusted roots and linked checkouts, Pi for the session project. | User requested pi-layers integration; [public API](https://github.com/wayne930242/pi-layers#extension-api). | confirmed |
| What loads? | Route by file, nearest package and changed lines before reading a check body. | User excludes unrelated edits and other frameworks. | confirmed |
| What runs? | Inert checks and user-approved external checks only. Project data cannot select an executable or its arguments. | User chose prior approval outside the project. | confirmed |
| Where does feedback go? | Extend the existing successful edit/write validator. Keep the close guard and task evidence independent. | [Extension responsibilities](../../how-it-works.md). | grounded |
| Why not install another hook manager? | Keep a single dispatch path and existing trust decisions. | [pi-edit-hooks](https://www.npmjs.com/package/pi-edit-hooks) groups by manifest; [pi-yaml-hooks](https://www.npmjs.com/package/pi-yaml-hooks) maintains its own trust and reload state. | grounded |
