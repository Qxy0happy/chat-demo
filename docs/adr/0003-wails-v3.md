# 桌面壳改用 Wails v3

2026-12-10，桌面壳从 Tauri 2（Rust + WebKitGTK）改为 Wails v3.1.0（Go + GTK4/WebKitGTK 6.0）。前端仍是现有 rspack 产物，页面从固定源 `wails://localhost` 加载，系统集成由 Go 完成；会话与设置不迁移，用户在新壳中重新填写 API Key。外链、下载与附件预览通过同源 `/api/external`、`/api/download`、`/api/preview` 三个窄端点桥接，前端只在桌面环境启用这些调用。打包继续使用 PKGBUILD + makepkg，测试改为 server 构建的 Playwright 套件加原生冒烟检查。

本 ADR 取代 `0001-tauri-pacman.md` 与 `0002-fixed-origin-data-directory.md`；两者已按 ADR 约定删除，历史见版本控制。

考虑过的选项：

- **继续使用 Tauri 2**：行为已验证，但 Rust 冷构建 8–20 分钟，是本次替换的主要动机；放弃。
- **Wails 的 GTK3/WebKit2GTK 4.1 兼容路径**：可保留旧依赖，但属于兼容分支，且存在权限处理缺口（#5552）；放弃，改用默认 GTK4 栈。
- **迁移旧数据**：旧存储按 `tauri://localhost` 源隔离，新壳的源是 `wails://localhost`，Linux 不提供 WebView 数据目录选项；原地复用不可行，导出再导入只是一次性成本。决定接受全新开始，旧目录保留到新壳验证通过后由用户确认删除。
- **修改或内置 Wails 以保留原生导航与下载拦截**：上游的导航策略 PR #6300 尚未合并，跟随成本高；改用前端最小桥接。
- **nfpm 的 archlinux 打包**：可少维护 PKGBUILD，但会改变“本地包”的定义并失去现有桌面模板控制；暂缓，先保留 PKGBUILD。

后果：

- 新数据目录为 `$XDG_DATA_HOME/deepseek-chat-demo`（由 `LinuxOptions.ProgramName` 决定），缓存为 `$XDG_CACHE_HOME/deepseek-chat-demo`；旧目录 `~/.config/local.deepseek-chatdemo` 不再使用。
- 包依赖从 `gtk3`/`webkit2gtk-4.1` 改为 `gtk4`/`webkitgtk-6.0`。
- GUI 测试不再使用 `tauri-driver`；原生窗口、单实例、下载等行为改由冒烟脚本与人工清单覆盖。
- `wails://localhost` 是安全上下文，语音输入与 IndexedDB/localStorage 可用；剪贴板写入在真实用户手势下仍需回归（无手势时 WebKit 返回 `NotAllowedError`，前端有 `execCommand` 回退）。
- 真实 API 的 CORS 预检已通过（无 Key 的 401 响应可读）；带 Key 的 SSE 流式读取仍需一次实测。

验证：

- Wails v3.1.0 最小探针在 gamescope headless 下报告：origin `wails://localhost`、`isSecureContext: true`、localStorage/IndexedDB 可用、`getUserMedia({audio:true})` 成功；对 `https://api.deepseek.com` 的 POST 返回 401（`type: cors`），证明预检接受该源。
- 数据目录探针：`$XDG_DATA_HOME/<ProgramName>`；缓存 `$XDG_CACHE_HOME/<ProgramName>`。
- 构建时间：首次 `wails3 build` 26.4 秒（含 npm install 25 秒）；增量 1.5 秒。Tauri 冷构建基线为 8–20 分钟。
