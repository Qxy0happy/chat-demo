# Wails 桌面壳验收清单

日期：2026-12-10
范围：桌面壳从 Tauri 2 替换为 Wails v3.1.0（GTK4/WebKitGTK 6.0）后的验收。
自动化入口与前置条件见 [tests/desktop/README.md](../../tests/desktop/README.md)。

## 已自动验证

| 项目                                   | 命令                                     | 结果                                                      |
| -------------------------------------- | ---------------------------------------- | --------------------------------------------------------- |
| Go 单元测试                            | `pnpm test:desktop`                      | 通过                                                      |
| 聊天回归                               | `pnpm test:chat`                         | 1/1 通过（Wails server + mock API + Playwright Chromium） |
| 原生启动、数据目录、单实例退出         | `pnpm test:gui`                          | 通过（gamescope headless）                                |
| 包契约（依赖、图标、桌面入口、许可证） | `pnpm test:package`                      | 5/5 通过                                                  |
| 前端类型检查、lint、生产构建           | `pnpm type` / `pnpm lint` / `pnpm build` | 通过                                                      |
| 桌面二进制构建                         | `pnpm build:gui`                         | 通过                                                      |

探针结果（Wails v3.1.0，gamescope headless）：

- 页面源为 `wails://localhost`，`isSecureContext` 为 true；localStorage 与 IndexedDB 可用。
- `getUserMedia({audio:true})` 取得音频流；麦克风权限路径不需要额外配置。
- 对 `https://api.deepseek.com` 的无 Key POST 返回 401 且 `response.type` 为 `cors`，说明预检接受该源；带 Key 的聊天由用户在真实桌面实测正常。
- 无用户手势时 `navigator.clipboard.writeText` 返回 `NotAllowedError`；前端已有 `document.execCommand('copy')` 回退。
- 数据目录为 `$XDG_DATA_HOME/deepseek-chat-demo`（由 `LinuxOptions.ProgramName` 决定），缓存为 `$XDG_CACHE_HOME/deepseek-chat-demo`。
- 增量 `pnpm build:gui` 约 1–2 秒；首次含 npm install 约 26 秒。

## 用户实测

- 2026-12-10：用户报告新壳聊天功能正常（发送消息与流式回复）。这是用户运行结果，不是自动化断言；未确认是否通过 `pacman -U` 安装的包启动。

## 待人工确认（UNVERIFIED）

除用户实测的聊天功能外，以下项目需要真实桌面会话或 `pacman -U` 安装，当前未执行：

- [ ] `(cd packaging && PKGDEST=/tmp/chat-demo-pkg makepkg -f)` 生成包，`sudo pacman -U` 安装。
- [ ] 从应用菜单启动；窗口标题为 **DeepSeek Chat Demo**；任务栏/Alt-Tab 分组正确。
- [ ] X11 与 Wayland 会话各启动一次。
- [ ] 首次启动后 `~/.local/share/deepseek-chat-demo/storage` 创建；关闭重启后会话、设置与附件保留；升级包后仍保留。
- [ ] 点击引用/外链：系统默认浏览器打开，应用窗口不跳转；`mailto:` 等协议被拒绝。
- [ ] 导出 ZIP 落在 `XDG_DOWNLOAD_DIR`（未配置时 `~/Downloads`）；同名文件追加 ` (1)`；中文文件名正确。
- [ ] 附件下载与 PDF/图片预览窗口；SVG 附件走下载路径。
- [ ] 语音输入取得麦克风；回复朗读可用。
- [ ] 复制按钮在真实用户手势下写入剪贴板（包括 `navigator.clipboard` 不可用时的回退）。
- [ ] 第二次启动聚焦已有窗口（冒烟只验证了第二个进程退出）。
- [ ] Ctrl+C / Ctrl+V / Ctrl+A、粘贴与拖拽图片。
- [ ] `sudo pacman -R deepseek-chat-demo` 不删除数据目录。

旧数据目录 `~/.config/local.deepseek-chatdemo` 在 2026-12-10 检查时不存在（0 个文件），因此没有执行删除操作；新数据目录 `~/.local/share/deepseek-chat-demo` 约为 596 KB。

## 已知风险

- Wails v3.1 的 Linux 已知问题：关闭窗口后 WebProcess 可能短暂残留（#6505）、WebKitGTK/JSC 主循环偶发崩溃（#5631）。当前只打开一个主窗口，预览窗口按需创建；如遇崩溃需记录栈并评估是否固定到后续补丁版本。
- Playwright 自带的 WebKit 构建针对 Ubuntu 24.04，依赖 `libicu74`，在 Arch 上无法启动；页面回归改用 Chromium。生产 WebKitGTK 的差异由原生冒烟与上表人工项覆盖。
- `/api/download` 在 GTK 主线程读取并写入文件；大体积导出期间界面可能短暂停顿，需在人工验收中观察。
