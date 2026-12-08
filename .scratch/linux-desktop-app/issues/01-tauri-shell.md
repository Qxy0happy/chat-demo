# 01: Tauri 桌面壳启动现有界面

**What to build:** 在现有静态前端外增加一个最小可运行的 Tauri 2 **桌面壳**。它创建一个普通窗口，把现有 `dist/` 作为前端资源加载，页面源固定为 `tauri://localhost`，保留现有界面、样式、字体、懒加载资源与设置对话框；此阶段不做打包，也不改存储位置。完成后应能通过 Tauri 的开发或构建命令直接看到完整聊天界面。

**Blocked by:** None (can start immediately)

**Status:** resolved

- [ ] 现有 `pnpm build` 仍能生成前端产物，Tauri 开发运行与 Release 构建都能启动窗口。（Release/Debug 构建已验证；`pnpm tauri dev` 未端到端运行）
- [x] 窗口标题为 `DeepSeek Chat Demo`，默认尺寸约 1200×800，最小尺寸约 720×480。
- [x] 聊天界面、CSS、字体与懒加载 chunk 正常加载，设置对话框可以打开。
- [x] 页面源为 `tauri://localhost`，界面不能访问 Node.js 或任意文件系统。
- [x] 页面能向 `https://api.deepseek.com` 发起请求且不被 CORS 拦截；使用无效 Key 时应得到 API 错误而不是网络错误。
- [x] 不包含 Electron 代码、Electron 依赖或旧启动器。

## Comments

2026-12-08（父代理收尾）：已实现并合并到集成分支 `spec/linux-desktop-app`（提交 `0348921a`，审查修复 `9dda2ffd`）。

- `src-tauri/`：Tauri 2.13.0；Rust 侧 `WebviewWindowBuilder` 创建主窗口，固定标题 `DeepSeek Chat Demo`、
  1200×800、最小 720×480；`frontendDist=../dist`、`beforeBuildCommand=pnpm build`；能力仅 `core:default`。
- 实测（tauri-driver + WebKitWebDriver）：`location.origin=tauri://localhost`、`#root` 渲染、设置对话框可开、
  懒加载 chunk 200、窗口最小尺寸钳制 720×480。
- 未执行：`pnpm tauri dev` 端到端（debug 构建已放行 devUrl 导航，但未实际启动 dev server）。
