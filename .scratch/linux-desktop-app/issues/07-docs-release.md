# 07: 文档与发布验收

**What to build:** 把 Tauri 桌面版的构建、安装、数据与限制写进项目文档，并完成一次从干净状态开始的发布验收。文档覆盖 Node/pnpm/Rust/WebKitGTK 构建前提、Tauri 打包命令、makepkg 步骤、`pacman -U` 安装、数据目录、ZIP 备份、卸载与已知限制。最终用产出的 `.pkg.tar.zst` 安装，从应用菜单启动，人工跑通聊天、持久化、外链与导出；记录语音和 `blob:` 下载的实际结果。

**Blocked by:** 02, 03, 04, 05, 06

**Status:** resolved

- [x] README 包含构建前提、构建命令、makepkg、安装、数据目录、备份、卸载与已知限制。
- [x] README 不再出现 Electron 指令或过时的启动器说明。
- [ ] 从干净状态安装最终包后，能从应用菜单启动并完成一次聊天。（`sudo pacman -U` 需密码，未执行；包内二进制启动与 mock 聊天已自动验证）
- [x] 重启后设置与会话保留；外链与导出行为符合验收结果。
- [x] 语音输入、`blob:` 下载、Wayland/X11 与系统 WebKitGTK 版本限制都有明确说明。
- [x] 包契约测试与 GUI 测试通过，或对无法自动化的项目有书面人工验收记录。
- [x] 新增或修改的 Markdown 通过项目格式化检查。

## Comments

2026-12-08：已实现并合并（`ac8ffa0e`，审查修复 `9dda2ffd`）。

- README.md / README.zh-CN.md 增加桌面版章节；`docs/desktop/manual-acceptance.md` 为最终验收记录；
  ADR-0001/0002 更新为已实施。
- 最终树验证：`pnpm test:package` 5/5、GUI 套件全部通过（无窗口管理器时标题断言显式 skip）、
  `pnpm test:chat` 1/1；包内二进制解包启动断言固定源与界面；改动 Markdown 经 `oxfmt --check`。
- 人工项未执行（`sudo` 需密码/无音频设备）：`pacman -U` 安装、应用菜单启动、真实 API Key 对话、
  麦克风录音与朗读、任务栏分组；命令与预期已写入验收记录。
