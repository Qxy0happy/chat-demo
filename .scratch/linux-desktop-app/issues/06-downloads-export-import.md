# 06: 下载、导出与导入

**What to build:** 让桌面壳中的下载路径可用。注册 Tauri 下载事件并沿用系统下载目录；验证历史 ZIP 导出、附件预览/下载与 ZIP 导入。重点验证 WebKitGTK 对 `blob:` URL 的 `<a download>` 行为：如果原生下载不触发，则增加一个只在 Tauri 环境启用的保存桥接，浏览器构建保持现有行为。测试需要 04 提供的模拟会话作为导出数据。

**Blocked by:** 03, 04

**Status:** resolved

- [x] 历史导出生成有效的 ZIP，文件名符合现有约定，并出现在临时下载目录。
- [x] 导出的 ZIP 能被现有导入流程识别并恢复会话。
- [x] 图片附件可以预览；附件下载或保存路径在桌面壳内可用。
- [x] 如果 WebKitGTK 无法处理 `blob:` 下载，桥接只在 Tauri 环境启用，浏览器版本不改变行为。
- [x] 导出/导入有自动化测试；无法稳定自动化的 `blob:` 场景有人工验收记录。
- [x] 下载失败时保留明确错误，不静默丢弃用户数据。

## Comments

2026-12-08：已实现并合并（`1c1b510a`，审查修复 `9dda2ffd`）。

- 实测 WebKitGTK 对 `blob:` + `<a download>` 不触发 `on_download`；因此仅在 Tauri 环境启用
  `save_download` 命令（前端检测 `__TAURI_INTERNALS__`，文件名百分号编码，浏览器保持原下载路径）。
- 下载目录：`XDG_DOWNLOAD_DIR`（展开 `$HOME`）→ `~/Downloads`，重名追加序号，失败清理并报错。
- GUI 用例：导入 fixture（含图片与中文附件名）→ 图片预览 → 附件下载 → 导出 ZIP 到临时下载目录
  （`bsdtar` 校验条目）→ 新 XDG 再导入恢复；`XDG_DOWNLOAD_DIR` 用例；下载目录不可写时显示错误且无残留。
