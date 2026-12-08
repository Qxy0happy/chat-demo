# 03: 固定数据目录、持久化与 WebDriver 测试缝

**What to build:** 把 WebView 的 **数据目录** 固定到 `$XDG_CONFIG_HOME/local.deepseek-chatdemo`，确保 localStorage、IndexedDB、缓存与 Cookie 都落在该目录；未设置 `XDG_CONFIG_HOME` 时回落到 `~/.config/local.deepseek-chatdemo`。同时建立第一套 GUI 测试缝：用 `tauri-driver` 与系统 `webkit2gtk-driver` 启动构建出的二进制，通过临时 `XDG_CONFIG_HOME` 隔离测试数据。完成后，用户修改的设置与未发送草稿在重启后仍然存在，且自动化测试能验证这一点。

**Blocked by:** 01

**Status:** resolved

- [x] 设置临时 `XDG_CONFIG_HOME` 启动应用后，数据写入 `$XDG_CONFIG_HOME/local.deepseek-chatdemo`，不写入真实用户配置目录。
- [x] 通过界面修改主题或界面语言，退出并重启，设置保持。
- [x] 在输入框留下一条未发送草稿，退出并重启，草稿恢复。
- [x] 测试命令能启动打包前的 Tauri 二进制，断言窗口标题、界面出现与设置对话框可打开。
- [x] 缺少 `tauri-driver`、`webkit2gtk-driver` 或显示环境时，GUI 测试跳过并给出明确原因。
- [x] 生产代码不增加测试专用开关；隔离完全依赖 `XDG_CONFIG_HOME`。

## Comments

2026-12-08：已实现并合并（`3c78da6d`，审查修复 `9dda2ffd`）。

- Rust 解析 `$XDG_CONFIG_HOME/local.deepseek-chatdemo`（未设置或为空时回落 `~/.config/...`），
  传给 `WebviewWindowBuilder::data_directory`；无测试专用开关。
- GUI 测试缝：`tests/desktop/`（`node --test` + 裸 W3C WebDriver + `tauri-driver`/`WebKitWebDriver`）。
- 覆盖：窗口标题（有窗口管理器时经 `xprop`，无 X11/无 WM 显式 skip）、XDG 隔离且真实配置目录未写入、
  主题与语言跨重启、HOME 回落、草稿跨重启；缺驱动或显示环境时给出跳过原因。
- 草稿持久化：新增 `chat-demo:drafts` localStorage 键（票面要求；附件不入库）。
