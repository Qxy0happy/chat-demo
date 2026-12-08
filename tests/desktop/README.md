# 桌面端 GUI 测试

最高层测试缝：用 `tauri-driver` + 系统 `WebKitWebDriver` 启动构建出的 Tauri 二进制，
通过 W3C WebDriver 协议驱动真实界面。不使用 Playwright / Chromium / Selenium。

## 运行

```sh
pnpm test:gui     # 二进制缺失或构建输入（src、rspack 配置、src-tauri）比它新时先执行 pnpm build:gui
pnpm build:gui    # pnpm tauri build --debug --no-bundle（嵌入当前 dist 与固定数据目录逻辑）
```

前置条件：`tauri-driver`、`/usr/bin/WebKitWebDriver`、以及 `DISPLAY` 或 `WAYLAND_DISPLAY`。
缺失时每个 GUI 测试以 `node:test` skip 报出明确原因；`pnpm type` / `pnpm lint` / `pnpm build`
不依赖 GUI 环境。

包内二进制启动用例额外读取 `DEEPSEEK_PKG`（`pnpm test:package` 产出的 `.pkg.tar.zst`）；
未设置时该用例以明确原因 skip，其余 GUI 用例照常运行。

无窗口管理器的 headless Xwayland（如 `gamescope --backend headless`）只跳过窗口标题用例，
原因写作 `window title needs a window manager (X11 _NET_CLIENT_LIST)`；其余 GUI 用例照常运行。

## 隔离

- 每个测试创建临时 `XDG_CONFIG_HOME`，WebView 数据目录固定落在
  `$XDG_CONFIG_HOME/local.deepseek-chatdemo`，测试结束删除。
- 断言真实 `~/.config/local.deepseek-chatdemo` 未被改动（前后递归快照对比）。
- 失败时保留临时目录（含 `failure-screenshot.png`）并打印驱动输出，便于复现。
- 测试不需要真实 API Key、网络或用户数据；首次启动自动打开的设置弹窗用
  `dismissStartupDialog` 关闭。

## 结构

| 文件                          | 职责                                                                                  |
| ----------------------------- | ------------------------------------------------------------------------------------- |
| `run.mjs`                     | 入口：按需构建二进制，串行运行 `node --test`                                          |
| `lib/env.mjs`                 | 仓库路径、二进制路径、skip 原因、临时 XDG、X11 环境与 `xprop` 标题查询、目录快照      |
| `lib/webdriver.mjs`           | 启动/停止 `tauri-driver`、极简 W3C 客户端（会话、查找、点击、输入、脚本、截图、轮询） |
| `lib/app.mjs`                 | 应用夹具 `withApp`（临时 XDG + 会话 + 重启）、启动弹窗处理、双语选择器                |
| `gui.test.mjs`                | 窗口标题、界面与设置弹窗、数据目录隔离与设置持久化、草稿重启恢复                      |
| `links.gui.test.mjs`          | 外链交系统浏览器、非 HTTP 协议拒绝、主窗口导航限制、单实例、麦克风与 Blob 预览降级    |
| `export.gui.test.mjs`         | 导出/导入、附件下载（含非 ASCII 文件名）、`XDG_DOWNLOAD_DIR` 与失败清理               |
| `package-launch.gui.test.mjs` | `DEEPSEEK_PKG` 指定的 pacman 归档解包后启动包内二进制，验证固定源与设置弹窗           |

## 扩展约定

- 新增用例写在同一 `gui.test.mjs` 或新的 `*.gui.test.mjs`（`run.mjs` 只收集这两类文件；`package.test.mjs` 属于 `test:package`）。测试文件内保持串行，避免共享 `DISPLAY` 时互相干扰。
- 优先复用 `withApp` / `selectors` / `waitUntil`；需要新 helper 时追加到 `lib/`，不要引入第二套运行器或浏览器。
- 只断言外部可观察行为（DOM 可访问属性、localStorage 键、数据目录内容），不断言哈希类名、内部 Rust 函数或精确 DOM 结构。
- 界面没有 test id：用 role、`aria-label` 或中英文可见文案定位。
- 设置类断言先通过真实界面修改，再重启后用 localStorage 键、`document.documentElement.lang`、`body.dark`
  与弹窗选中态交叉验证。
