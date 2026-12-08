# 02: 生成并安装 Arch 本地包

**What to build:** 配置 Tauri 的 pacman bundler，使项目能生成 Arch 可安装的**本地包**。设置产品名、应用标识、主二进制名、包名、版本、`pkgrel`、许可证、系统依赖、图标与带 `StartupWMClass` 的桌面模板；从**官方标识**生成 Tauri 所需的多尺寸图标。先用 Tauri 打包，再在生成的目录运行 makepkg 得到 `.pkg.tar.zst`，最后用 `pacman -U` 安装并从应用菜单启动。

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] 构建产物命名为 `deepseek-chat-demo-0.1.4-1-x86_64.pkg.tar.zst`。
- [ ] 包元数据包含包名 `deepseek-chat-demo`、版本 `0.1.4`、架构 `x86_64`，并声明 `webkit2gtk-4.1`、`gtk3`、`librsvg`、`xdg-utils` 等运行时依赖。
- [ ] 包内包含应用二进制、桌面入口、各尺寸 hicolor 图标与许可证；不包含 `node_modules`、Rust 构建目录或源码映射。
- [ ] `desktop-file-validate` 通过，`StartupWMClass` 与应用二进制名一致。
- [ ] `pacman -U` 安装后能从应用菜单启动，`pacman -R` 卸载后数据目录仍然存在。
- [ ] 新增包契约测试，能在不启动图形界面的情况下检查产物名称、元数据、内容与桌面入口。
