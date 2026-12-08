# 桌面版发布验收记录

记录日期：2026-12-08
代码状态：书签 `spec/linux-desktop-app` 的 `1c1b510`（工作区在 `ticket-07` 上仅新增文档）
运行环境：Arch Linux（内核 7.3.8），WebKitGTK 2.54.4，GTK 3.24.52，Rust 1.100.1，Node 26.14.0，pnpm 12.26.0
会话：Wayland（`WAYLAND_DISPLAY=wayland-1`）并带 Xwayland（`DISPLAY=:0`）
数据目录：每个 GUI 用例使用独立的临时 `XDG_CONFIG_HOME`，不接触真实用户配置。

## 结论摘要

| 验收项                                                           | 方式                                         | 结果                           |
| ---------------------------------------------------------------- | -------------------------------------------- | ------------------------------ |
| 前端构建、类型检查、lint                                         | `pnpm build` / `pnpm type` / `pnpm lint`     | 通过                           |
| 变更 Markdown 的格式化                                           | `pnpm exec oxfmt --check ...`                | 通过                           |
| 包契约（元数据、内容、桌面入口）                                 | `pnpm test:package`（重新构建 Release 包）   | 5/5 通过                       |
| 解包后的包内二进制启动                                           | 解压 `.pkg.tar.zst` 后经 `tauri-driver` 启动 | 通过，源为 `tauri://localhost` |
| 聊天链路（mock API）                                             | `pnpm test:chat`                             | 1/1 通过                       |
| 持久化与重启                                                     | `pnpm test:gui`                              | 通过                           |
| 外链与导航拦截                                                   | `pnpm test:gui`                              | 通过                           |
| 导出/导入与 `blob:` 下载                                         | `pnpm test:gui`                              | 通过                           |
| 语音权限路径                                                     | `pnpm test:gui`                              | 通过（取得音频流）             |
| 真实 `pacman -U`、应用菜单启动、真实 API、录音、朗读、任务栏分组 | 人工                                         | **UNVERIFIED**，见文末         |

本机 `sudo` 需要密码，因此没有实际执行 `pacman -U` / `pacman -R`；安装形态用“解包 + 启动包内二进制”验证，
与包内容测试共同覆盖打包结果。所有自动化命令都在本工作区实际运行过，下列结果来自当次输出。

## 1. 依赖与基础检查

命令与结果：

```sh
pnpm install --frozen-lockfile   # Lockfile is up to date; Done in 105ms
pnpm build                       # Rspack compiled successfully in 1.54s
pnpm type                        # exit 0
pnpm lint                        # Found 0 warnings and 0 errors (124 files)
pnpm exec oxfmt --check README.md README.zh-CN.md \
  docs/desktop/manual-acceptance.md docs/adr/0001-tauri-pacman.md
                                 # All matched files use the correct format.
```

构建前提已满足：`base-devel`（`makepkg` 7.1.0 / `fakeroot` 1.37.2）、`gtk3`、`webkit2gtk-4.1`、
`librsvg`、`xdg-utils` 均已安装；`tauri-driver` 与 `/usr/bin/WebKitWebDriver` 可用于 GUI 测试。

## 2. 包契约测试

```sh
KEEP_PKG_TEMP=1 pnpm test:package
```

`KEEP_PKG_TEMP=1` 用于保留测试临时目录与产物，便于下一步解包；普通运行会在成功后清理。
该命令先执行 `pnpm tauri build --bundles pacman`（内部运行 `pnpm build` 并编译 Release 二进制），
再在 `src-tauri/target/release/bundle/pacman` 中以显式 `PKGDEST` 运行 `makepkg -f`。

实际结果（耗时 70.7s）：

```text
✔ artifact name carries package name, version, release and architecture
✔ .PKGINFO declares package metadata and runtime dependencies
✔ package installs the binary, desktop entry, icons and license
✔ package ships no build leftovers, dependencies or source maps
✔ desktop entry validates and groups windows under the binary name
ℹ tests 5  pass 5  fail 0
```

产物名与内容：

```text
deepseek-chat-demo-0.1.4-1-x86_64.pkg.tar.zst
usr/bin/deepseek-chat-demo
usr/lib/DeepSeek Chat Demo/gstreamer-1.0/libgsttauriasset.so
usr/share/applications/DeepSeek Chat Demo.desktop
usr/share/icons/hicolor/{32x32,64x64,128x128,256x256,512x512}/apps/deepseek-chat-demo.png
usr/share/licenses/deepseek-chat-demo/LICENSE
```

`.PKGINFO`：`pkgname=deepseek-chat-demo`、`pkgver=0.1.4-1`、`arch=x86_64`，声明
`gtk3`、`webkit2gtk-4.1`、`librsvg`、`xdg-utils`。`desktop-file-validate` 通过，桌面入口含
`Exec=deepseek-chat-demo`、`Icon=deepseek-chat-demo`、`StartupWMClass=deepseek-chat-demo`、
`Categories=Network;Chat;`。包内没有 `node_modules`、Rust 构建目录或源码映射。

## 3. 解包后的包内二进制启动

把上一步产出的归档解压到临时根目录，再通过与仓库 GUI 测试相同的 W3C 客户端
（`tests/desktop/lib/webdriver.mjs` 的 `startTauriDriver` + `WebDriver`）启动包内二进制；
`XDG_CONFIG_HOME` 指向新建临时目录。启动脚本为一次性脚本，未提交到仓库。

```sh
bsdtar -xpf /tmp/deepseek-pkg-dest-SbfWRz/deepseek-chat-demo-0.1.4-1-x86_64.pkg.tar.zst \
  -C /tmp/ticket07-pkg-root
# tauri-driver 会话启动 /tmp/ticket07-pkg-root/usr/bin/deepseek-chat-demo
```

实际结果：会话建立成功，页面加载完成并出现 `textarea`；`location.origin` 为 `tauri://localhost`，
`location.href` 为 `tauri://localhost/`。界面文本包含 `New chat`、`Settings`、`How can I help you?`，
设置按钮存在。数据目录已在临时 `XDG_CONFIG_HOME` 下创建为 `local.deepseek-chatdemo`，
其中出现 `CacheStorage`、`WebKitCache`、`databases`、`storage`、`hsts-storage.sqlite`、`mediakeys`，
说明固定数据目录与本地存储已生效。截图保存为 `/tmp/ticket07-pkg-launch.png`（临时文件，未提交）。

窗口标题的断言由 `pnpm test:gui` 在 X11 下用 `xprop` 完成：窗口 `0x1000003` 的标题为
`DeepSeek Chat Demo`。`document.title` 仍是前端页面标题，这是预期行为；桌面窗口标题由 Tauri 固定。

## 4. 聊天链路（mock API）

```sh
pnpm build:gui:mock   # 构建指向本地 mock API 的调试二进制（46.3s，增量）
pnpm test:chat        # 1/1 通过，9.07s
```

通过真实设置弹窗写入 `mock-api-key`（经 mock `/models` 校验后保存），发送提问，断言用户消息出现、
停止按钮出现、助手回复逐段增长直至完整、停止按钮消失；再发送慢速回复并在生成中停止，断言正文不再增长；
最后重启应用，断言会话仍在。全程不访问真实网络或真实 API Key。

## 5. 持久化与重启

```sh
pnpm build:gui   # 构建调试二进制（10.1s，增量）
pnpm test:gui    # 12/12 通过，42.0s
```

与持久化相关的用例：

- `GUI: window title, chat UI and settings dialog`：窗口标题、聊天界面、设置弹窗。
- `GUI: data stays in XDG_CONFIG_HOME and settings survive restart`：主题切换后重启仍保留，数据落在临时
  `XDG_CONFIG_HOME`，真实 `~/.config/local.deepseek-chatdemo` 前后快照未变化。
- `GUI: falls back to HOME/.config when XDG_CONFIG_HOME is unset`：未设置变量时回落到 `~/.config`。
- `GUI: unsent draft text survives restart`：未发送草稿跨重启恢复。

聊天测试同时覆盖了“会话跨重启仍在”的场景（见第 4 节）。

## 6. 外链与导航拦截

由 `pnpm test:gui` 中的 `links.gui.test.mjs` 覆盖，全部通过：

- `GUI: http(s) new-window requests are handed to the system browser`：临时 `PATH` 中的假 `xdg-open`
  收到目标 URL，窗口句柄数不变。
- `GUI: non-http(s) new-window requests are refused`：`mailto:` / `file:` 不调用 `xdg-open`，
  不创建窗口，页面 URL 不变。
- `GUI: main window cannot navigate away from the app origin`：脚本导航到 `https://example.com` 后
  `location.origin` 仍为 `tauri://localhost`，输入框可用。
- `GUI: a second launch exits while the first instance keeps running`：第二个进程 140ms 内以 0 退出。

真实浏览器打开未验证（见文末第 3 项）。

## 7. 导出、导入与 `blob:` 下载

由 `pnpm test:gui` 覆盖，全部通过：

- `GUI: export writes a valid archive to downloads and a fresh import restores it`：先导入夹具 ZIP，
  打开会话与图片预览，下载非图片附件，再导出历史；断言 ZIP 出现在临时下载目录，内容含
  `manifest.json`、`chat_session_index.json`、会话文件与附件；随后在全新数据目录导入该 ZIP，
  断言会话与内容恢复。
- `GUI: a failed export reports an error and leaves no partial file`：下载目录被普通文件占位时导出失败，
  界面显示错误，不留下部分 ZIP，应用保持可用。
- `GUI: same-origin blob preview opens without breaking the app`：点击同源 `blob:` 链接后打开预览窗口，
  正文为 `blob preview`，应用继续响应。

WebKitGTK 不会为 `blob:` URL 触发原生下载事件（本机 2.54.4 实测），桌面壳因此用 Tauri 专属
`save_download` 命令写入系统下载目录；上述导出与附件下载断言证明该路径可用。

## 8. 语音

`GUI: microphone requests are handled without breaking the app` 通过：页面调用
`navigator.mediaDevices.getUserMedia({ audio: true })` 返回 `{"ok":true,"error":null}`，
应用不崩溃、不空白。这只证明权限与媒体流入口可用，不代表真实录音、转写或朗读可用（见文末第 4、5 项）。

## 9. 需要人工验收的项目（UNVERIFIED）

以下项目需要真实 `sudo`、桌面菜单、API Key、音频设备或窗口管理器，本机自动化无法替代。
本次**未执行**，结果均标为 **UNVERIFIED**。

### 1. 真实安装与从应用菜单启动

```sh
sudo pacman -U deepseek-chat-demo-0.1.4-1-x86_64.pkg.tar.zst
```

预期：pacman 解析依赖并安装；应用菜单出现 **DeepSeek Chat Demo**，图标正确；从菜单启动后显示聊天界面。
**UNVERIFIED**：本机 `sudo` 需要密码，未实际安装。包内容、依赖声明与桌面入口已由第 2、3 节验证。

### 2. 真实 API Key 的完整对话与重启

步骤：安装并启动应用，在设置中填入有效 API Key，发送一条消息，关闭并重新启动应用。
预期：流式回答正常；重启后会话、附件、主题、语言、位置、朗读音色、深度思考、智能搜索与侧边栏状态保留。
**UNVERIFIED**：未使用真实 API Key 和真实网络；mock API 路径见第 4、5 节。

### 3. 外链交给真实浏览器

步骤：在助手回复中点击引用链接或任意 `target="_blank"` 的 http(s) 链接。
预期：默认浏览器打开该地址，应用窗口保持原页面，不新增 WebView 窗口。
**UNVERIFIED**：自动化只验证了假 `xdg-open` 收到参数，未启动真实浏览器。

### 4. 真实麦克风录音与语音转写

步骤：启动应用，点击麦克风按钮并允许录音，对着麦克风说一句话后停止。
预期：出现录音状态与转写文本；无权限弹窗；应用不崩溃。
**UNVERIFIED**：只验证了 `getUserMedia` 能取得音频流，未验证真实口述、转写与网络请求。

### 5. 回复朗读

步骤：完成一轮对话，点击助手回复上的朗读按钮。
预期：系统播放语音；无音频设备或服务时显示前端错误提示且应用继续运行。
**UNVERIFIED**：需要真实音频输出与有效 API Key。

### 6. Wayland / X11 窗口分组与托盘

步骤：分别在 Wayland 与 X11 会话中从应用菜单启动，检查任务栏图标、Alt-Tab 分组，并观察托盘区域。
预期：任务栏与 Alt-Tab 只有一项，图标使用包内图标，`StartupWMClass` 生效；没有托盘图标，关闭窗口即退出。
**UNVERIFIED**：自动化只验证了 X11 窗口标题；未验证真实任务栏分组、图标与托盘行为。

### 7. 卸载保留数据

```sh
sudo pacman -R deepseek-chat-demo
```

预期：包文件被移除，`~/.config/local.deepseek-chatdemo`（或 `$XDG_CONFIG_HOME/local.deepseek-chatdemo`）
保留；重新安装后数据仍可读取。
**UNVERIFIED**：未实际卸载。数据目录位于包外，结构上不会被 pacman 删除，但未做端到端观察。

## 附：自动化覆盖与测试入口

| 命令                | 覆盖范围                                                                                | 本次结果   |
| ------------------- | --------------------------------------------------------------------------------------- | ---------- |
| `pnpm test:package` | 构建 pacman 包；元数据、内容、桌面入口、无构建残留                                      | 5/5 通过   |
| `pnpm test:gui`     | 窗口与设置、持久化与回落、草稿、外链、导航、单实例、麦克风权限、`blob:` 预览、导出/导入 | 12/12 通过 |
| `pnpm test:chat`    | mock API 流式聊天、停止生成、重启后会话保留                                             | 1/1 通过   |

GUI 测试前置条件：`tauri-driver`、`/usr/bin/WebKitWebDriver`、`DISPLAY` 或 `WAYLAND_DISPLAY`。
缺失时用例以 `node:test` skip 并给出原因；包契约测试不依赖图形环境。
