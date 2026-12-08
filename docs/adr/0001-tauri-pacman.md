# 桌面壳采用 Tauri 2，并用 pacman bundler 生成 Arch 本地包

本项目是纯静态前端，需要以 Linux 桌面应用运行，且用户数据要跨重启保留。我们选择 Tauri 2 作为**桌面壳**，复用发行版的 WebKitGTK 作为**系统 WebView**，不再携带 Chromium；打包使用 Tauri 的 pacman bundler 生成 PKGBUILD 与归档，再运行 makepkg 得到 `pkg.tar.zst`。这样前端产物与 Rust 主程序一起嵌入单个可执行文件，安装包远小于 Electron 自包含方案，系统 WebKit 的安全更新也由发行版负责。

考虑过的选项：

- **Electron**：Chromium 行为一致，下载与语音更稳，但需要携带约 100 MB 的运行时；这是先前选择、现已放弃的方案。
- **PWA**：无需打包，但浏览器可以清理站点数据，不满足持久化底线。
- **手写 PKGBUILD 打包 Tauri 二进制**：更可控，但 Tauri 已生成桌面入口、图标与 PKGBUILD，重复维护没有收益。
- **自包含 WebKit**：不可行，WebKitGTK 与 GTK 是系统库，Tauri 的 Linux 方案本来就依赖它们。

后果：首次 Rust Release 编译通常需要 8–20 分钟，增量构建约 10–60 秒；WebKitGTK 的语音输入与 `blob:` 下载行为需要单独回归；系统 WebKitGTK 大版本升级后需要复测。包名为 `deepseek-chat-demo`，显示名为 `DeepSeek Chat Demo`，应用标识为 `com.deepseek.chatdemo`。

该决策已接受并已实施：需求与验收标准见 `.scratch/linux-desktop-app/spec.md`，实现从 `0348921`（Tauri 桌面壳）到 `1c1b510`（下载、导出与导入）的提交链，对应书签 `spec/linux-desktop-app`；打包配置在 `src-tauri/tauri.conf.json`，桌面入口模板在 `src-tauri/linux/deepseek-chat-demo.desktop`，实测记录见 `docs/desktop/manual-acceptance.md`。
