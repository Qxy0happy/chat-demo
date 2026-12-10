# 将 chat-demo 封装为 Arch Linux 桌面应用

Status: resolved

> 2026-12-10 更新：桌面壳已由 Tauri 2 改为 Wails v3，会话数据不迁移，外链、下载与附件预览改由
> 同源窄桥接端点处理；见 `docs/adr/0003-wails-v3.md`。下文保留为原始需求与验收契约。

## Problem Statement

当前 chat-demo 只能作为浏览器页面使用。用户需要每次找到静态文件或用开发服务器打开它，没有系统菜单入口、任务栏图标和独立窗口；会话、附件与设置保存在浏览器站点存储中，清理浏览器数据可能让它们消失；直接以 `file://` 打开时，存储行为也不够稳定。用户希望把它安装成一个普通的 Linux 应用：从应用菜单启动，重启后数据仍在，并且聊天、附件、语音、外链和导出等现有能力不被破坏。

## Solution

为现有静态前端增加一个 Tauri 2 桌面应用，使用发行版的 **系统 WebView**（WebKitGTK）渲染界面，用 Tauri 的 pacman bundler 生成 PKGBUILD 与归档，再运行 makepkg 得到可被 pacman 安装的**本地包**。安装后从应用菜单启动，页面通过**固定源** `tauri://localhost` 加载，用户数据存放在独立的**数据目录**中，升级包不会清除。Rust 主程序只负责窗口、数据目录、外链、下载与单实例等系统集成；聊天协议、界面和存储结构保持不变。

## User Stories

1. As a Linux 用户, I want 用 `pacman -U` 安装一个 `.pkg.tar.zst` 包, so that 我不需要安装 Node、pnpm 或 Rust 工具链就能使用应用。
2. As a Linux 用户, I want 从应用菜单启动 DeepSeek Chat Demo, so that 我不必每次打开终端或寻找 HTML 文件。
3. As a Linux 用户, I want 在菜单和任务栏看到正确的应用名称与图标, so that 我能把它当作普通桌面应用识别。
4. As a Linux 用户, I want 应用启动后直接显示现有聊天界面, so that 我不需要重新学习一套新界面。
5. As a Linux 用户, I want 窗口可以调整大小并保持可用的最小尺寸, so that 它在小屏和分屏环境下仍然可用。
6. As a Linux 用户, I want 再次启动应用时聚焦已有窗口而不是打开第二个实例, so that 我不会同时操作两份会话状态。
7. As a 新用户, I want 在设置中填写一次 API Key, so that 后续启动不必重复输入。
8. As a 注重隐私的用户, I want API Key 和会话只保存在本机, so that 除配置的 API 请求外，数据不会离开设备。
9. As a 长期用户, I want 关闭并重新打开应用后仍能看到全部会话, so that 我的聊天记录不会因重启丢失。
10. As a 长期用户, I want 重启后仍能看到会话中的图片与附件, so that 历史内容保持完整。
11. As a 长期用户, I want 主题、语言、位置、朗读音色、深度思考、智能搜索和侧边栏状态在重启后保留, so that 我不必重复配置。
12. As a 长期用户, I want 安装新版本的包后数据仍然存在, so that 升级不会让我丢失历史。
13. As a 长期用户, I want 卸载应用时不要静默删除我的会话, so that 我可以在需要时重新安装并继续使用。
14. As a 长期用户, I want 明确知道数据目录在哪里, so that 我可以自行备份或清理。
15. As a 长期用户, I want 把全部会话与图片导出为 ZIP, so that 我可以离线保存或迁移数据。
16. As a 长期用户, I want 从 ZIP 恢复会话, so that 我可以在重装或换机后继续使用。
17. As a 用户, I want 在应用内预览或下载附件, so that 文件功能与浏览器版本一致。
18. As a 用户, I want 点击引用、搜索结果或消息中的外部链接时用系统默认浏览器打开, so that 应用窗口不会被导航到无关页面。
19. As a 用户, I want 应用阻止页面自行跳转到任意外部地址, so that 我不会在不知情时离开聊天界面。
20. As a 用户, I want 用 Ctrl+C、Ctrl+V、Ctrl+A 等常用快捷键复制、粘贴和全选, so that 桌面端的编辑体验符合预期。
21. As a 用户, I want 粘贴或拖拽图片作为附件, so that 我可以直接分享截图。
22. As a 用户, I want 流式显示回答, so that 我不必等待完整回复生成。
23. As a 用户, I want 停止正在生成的回答, so that 我可以在内容不合适时立即中断。
24. As a 用户, I want 编辑提问、重新生成和切换消息分支, so that 我可以探索不同回答。
25. As a 用户, I want 使用智能搜索、来源引用和链接阅读, so that 回答中的信息可以追溯。
26. As a 用户, I want Markdown、代码高亮、KaTeX 公式和 Mermaid 图表正常渲染, so that 技术内容保持可读。
27. As a 语音用户, I want 在系统允许时使用语音输入, so that 我可以不通过键盘提问。
28. As a 语音用户, I want 使用回复朗读, so that 我可以收听回答。
29. As a 用户, I want API 不可达或请求失败时看到明确的错误提示, so that 我知道问题出在网络、Key 还是服务端。
30. As a 用户, I want 查看已有会话时不依赖网络, so that 离线时仍能阅读历史内容。
31. As a 用户, I want 系统主题变化时应用跟随浅色或深色模式, so that 界面与桌面环境一致。
32. As a 用户, I want 窗口标题始终显示应用名称而不是网页标题, so that 任务栏和窗口列表保持清晰。
33. As a 用户, I want 页面不能访问任意文件系统或执行本地命令, so that 聊天内容与本地文件之间保持隔离。
34. As a 用户, I want 应用只把 HTTP/HTTPS 链接交给系统浏览器, so that 自定义协议不会触发意外程序。
35. As a 用户, I want 包内包含许可证文件, so that 分发和自用时许可证信息完整。
36. As a 用户, I want 应用体积不包含一份独立的 Chromium, so that 安装和升级更轻量。
37. As a 用户, I want WebKitGTK 的安全更新由发行版统一提供, so that 我不需要等待应用重新打包浏览器内核。
38. As a 维护者, I want 包版本与前端版本保持一致, so that 我能确认安装的是哪个构建。
39. As a 维护者, I want 用 Tauri CLI 完成前端构建与 Rust 编译, so that 我不需要手工拼接二进制与资源。
40. As a 维护者, I want Tauri 的 pacman bundler 生成 PKGBUILD、桌面入口与图标, so that 我不必维护一份重复的打包脚本。
41. As a 维护者, I want 在生成的打包目录中运行 makepkg 得到 `.pkg.tar.zst`, so that 我能沿用 Arch 的原生安装流程。
42. As a 维护者, I want PKGBUILD 声明 `webkit2gtk-4.1` 等系统依赖, so that pacman 自动解析运行时库。
43. As a 维护者, I want 显式指定包名而不是默认的 `-bin` 后缀, so that 本地包名称与既有约定一致。
44. As a 维护者, I want 应用安装在标准系统路径并只暴露一个可执行文件, so that 系统目录不被散落文件污染。
45. As a 维护者, I want 桌面入口、图标和 `StartupWMClass` 正确匹配, so that 窗口能正确归组到应用图标。
46. As a 维护者, I want 包中不包含 `node_modules`、Rust 构建目录或源码映射, so that 安装体积和暴露面最小。
47. As a 维护者, I want WebKitGTK 或 GTK 缺失时 pacman 直接阻止安装, so that 用户不会得到一个无法启动的程序。
48. As a 测试者, I want 用隔离的 `XDG_CONFIG_HOME` 启动打包后的应用, so that 测试不会读写真实用户数据。
49. As a 测试者, I want 构建一个指向本地模拟 API 的测试包, so that 自动化测试不需要真实 API Key 或网络。
50. As a 测试者, I want 验证完整聊天流程, so that 桌面壳没有破坏流式协议。
51. As a 测试者, I want 验证设置与会话跨重启保留, so that 固定源和数据目录确实生效。
52. As a 测试者, I want 验证外链被交给系统浏览器且没有打开新窗口, so that 导航拦截行为可回归。
53. As a 测试者, I want 验证导出 ZIP 能实际下载, so that WebKitGTK 的 Blob 下载路径可用。
54. As a 测试者, I want 在不启动图形界面时检查包内容和元数据, so that 打包错误可以快速定位。
55. As a Wayland 或 X11 用户, I want 应用在两种会话下都能启动, so that 桌面环境选择不影响使用。
56. As a 用户, I want 语音不可用时看到原有错误提示而不是崩溃, so that 系统 WebKit 的能力差异不会破坏整个应用。

## Implementation Decisions

### 桌面壳与窗口

- 使用 Tauri 2 与 Rust 主程序；前端仍由现有 rspack 构建到 `dist/`，Tauri 配置把该目录作为 `frontendDist`，并在构建前执行现有的前端构建命令。
- 主窗口在 Rust 侧创建，以便设置 WebView 数据目录；窗口默认 1200×800，最小 720×480，标题固定为 `DeepSeek Chat Demo`，图标来自打包图标集。
- 不添加自定义菜单；WebKitGTK 的原生编辑快捷键继续可用。窗口保持普通桌面窗口行为，不实现托盘、通知或全局快捷键。
- 使用 Tauri 的 `single-instance` 插件：第二个实例启动时退出并聚焦已有窗口。
- 页面通过 Tauri 的内置自定义协议加载，Linux 上的源为 `tauri://localhost`，形成**固定源**。该协议由 Tauri 注册为安全上下文，localStorage、IndexedDB 与剪贴板 API 可在其中使用。
- 页面导航限制在应用边界内；所有 `window.open` 请求由 Rust 侧的 new-window 处理器接管。只有 HTTP/HTTPS 地址交给系统默认浏览器，其他协议一律拒绝，且不创建新的 WebView 窗口。
- 语音输入继续使用 `getUserMedia`，朗读继续使用 `AudioContext`。Rust 侧在 WebKit 请求麦克风权限时允许音频设备；如果发行版 WebKitGTK 构建不支持媒体流，前端显示原有错误，应用不崩溃。语音是尽力保留的能力，不作为发布阻塞项。
- 不修改前端页面标题、CSP 或 UI 结构；窗口标题由 Tauri 窗口配置固定。当前版本接受 WebKitGTK 安全警告的对应取舍，把 CSP 加固留到后续独立变更。
- 页面不能访问 Node.js 或任意文件系统；Tauri 能力只授予核心窗口能力，不启用 fs、shell 或任意 IPC 插件。系统集成全部在 Rust 侧完成。

### 数据与持久化

- WebView 的 data directory 显式设为 `~/.config/local.deepseek-chatdemo`，与包名、显示名解耦。WebKit 的 localStorage、IndexedDB、缓存与 Cookie 都由该目录承载。
- 会话、附件和消息分支继续使用现有 IndexedDB 数据库；设置继续使用现有 `chat-demo:*` localStorage 键；不新增数据库迁移，也不改变存储格式。
- 应用启动时读取 `XDG_CONFIG_HOME`；数据目录相对于该变量解析。测试通过设置 `XDG_CONFIG_HOME` 指向临时目录实现隔离，生产代码不增加测试专用开关。
- **持久化**的验收标准是：关闭并重新启动应用后，会话、附件与设置仍可读取；备份继续通过现有 ZIP 导出完成，不实现自动备份或跨设备同步。
- 卸载包不删除数据目录；文档说明手动清理方式与备份方式。
- API Key 继续以明文保存在数据目录的 localStorage 中，仅适合本机自用；本次不引入系统钥匙串或额外加密。

### 网络与现有能力

- 前端构建继续通过 `__API_ORIGIN__` 注入 API 地址，默认 `https://api.deepseek.com`；桌面壳不设置反向代理。
- API 服务对 `tauri://localhost` 的来源已返回反射式 CORS 头，允许 `authorization`、`x-api-key`、`anthropic-version`、`anthropic-beta` 与 `content-type` 请求头，因此流式消息、文件上传、语音接口无需改动请求层。
- WebKitGTK 2.54 已具备 Fetch 流式读取所需能力；打包验收必须实际发送一条消息，确认 SSE 解析与增量渲染正常。
- 外部链接、引用与搜索结果沿用现有 `window.open` 调用；Rust 侧统一接管并交给系统浏览器，不修改前端链接逻辑。
- 下载使用 Tauri 的 download 事件：允许请求并沿用系统下载目录。历史 ZIP 导出与附件下载必须在打包验收中实测；如果 WebKitGTK 对 `blob:` URL 不触发下载，则增加一个仅在 Tauri 环境启用的保存桥接（前端检测运行环境并调用一个 Rust 保存命令），浏览器构建保持原路径。
- 历史导入导出、附件 Blob URL、剪贴板写入等浏览器能力继续由固定源提供；不为桌面端另写一套存储实现。

### 打包与安装

- 使用 Tauri 的 `pacman` bundle target 生成 PKGBUILD 与预构建归档，再在该目录运行 makepkg 得到**本地包**，包名显式设为 `deepseek-chat-demo`，避免默认的 `-bin` 后缀。
- 包版本与 Tauri 配置中的版本同步为 `0.1.4`，`pkgrel` 为 1，架构为 `x86_64`；最终产物命名为 `deepseek-chat-demo-0.1.4-1-x86_64.pkg.tar.zst`。
- PKGBUILD 的依赖至少包含 `webkit2gtk-4.1`、`gtk3`、`librsvg` 与 `xdg-utils`；最终依赖以 `ldd` 与 `namcap` 的检查结果为准。没有托盘，因此不依赖 `libappindicator-gtk3`。
- Tauri 生成的包内包含应用二进制、桌面入口、hicolor 图标与许可证；启动器就是该二进制，不再额外写 shell 启动脚本。
- 使用自定义桌面模板补齐 `StartupWMClass=deepseek-chat-demo` 与 `Network;Chat;` 分类；`mainBinaryName`、桌面入口的 `Exec` 与 WM class 保持一致。
- **官方标识**取自 DeepSeek 官网 favicon（225×225），放大为 1024×1024 后交给 Tauri 图标生成器，产出 32、128、128@2x 等所需尺寸；源文件保留在仓库中，仅用于本地自用，不对外分发。
- 包不签名，安装方式为本地 `pacman -U`；不发布 AUR，不提供自动更新。Tauri 生成的 PKGBUILD 与归档保留在构建目录，作为打包中间产物，不手工维护第二份。
- 文档补充构建前提（Node 22.12+、pnpm、Rust 工具链、webkit2gtk-4.1、base-devel、makepkg、fakeroot）、构建命令、makepkg 步骤、安装命令、数据目录、备份方式与卸载说明。
- 首次 Rust Release 编译较慢是预期行为；增量构建应显著更快。构建脚本不缓存或伪造二进制。

### 错误处理

- 前端资源在构建时嵌入二进制；入口缺失应在构建阶段失败，而不是产生空白窗口。
- Tauri 启动失败时把错误写入标准错误并以非零状态退出；打包依赖确保 WebKitGTK 与 GTK 在安装阶段就存在。
- 下载、外链或麦克风不可用时，保留前端已有的错误提示，不静默吞掉，也不以崩溃代替降级。

## Testing Decisions

### 测试缝

采用单一最高层缝：**构建出的本地包**。测试把 `.pkg.tar.zst` 当作交付物，解包后检查包内容与元数据，再启动包内二进制驱动真实界面。这个缝同时覆盖 Tauri 配置、生成器、系统依赖、桌面入口、固定源、数据目录与前端集成；不为 Rust 主程序另设单元测试缝，也不重复测试前端已有逻辑。

### 好测试的标准

- 只断言外部可观察行为：安装包内容、窗口是否出现、界面是否可用、设置与会话是否跨重启保留、外链是否交给系统浏览器、下载文件是否生成。
- 不直接调用 Rust 内部函数，不断言私有类型、函数名或实现细节。
- 不依赖真实 API Key、真实网络、真实用户数据目录或真实下载目录。
- 每个测试使用独立临时目录，结束后清理；测试之间不共享状态。
- 不对哈希文件名、精确 DOM 结构或自动生成标题做脆弱断言。

### 测试工具与先例

项目当前没有测试基础设施，本次新增第一套桌面端测试，没有现成先例可复用。Tauri 的 GUI 测试使用 `tauri-driver` 与系统 `webkit2gtk-driver`，通过 WebDriver 协议驱动应用；包内容检查使用系统 `bsdtar` 与 `desktop-file-validate`。网络模拟不使用请求拦截，而是通过现有 `createConfig({ apiOrigin })` 构建一个指向本地 mock server 的测试前端，再走同一套 Tauri 打包流程。测试不引入 Playwright，也不下载 Chromium。

### 测试范围

1. **包契约测试（不启动图形界面）**：运行 Tauri 的 pacman bundle 与 makepkg，或读取已有产物，检查包内存在应用二进制、桌面入口、各尺寸图标、许可证；检查 `.PKGINFO` 中的包名、版本、架构与系统依赖；用 `desktop-file-validate` 校验桌面入口；断言包内没有 `node_modules`、Rust 构建目录或源码映射。
2. **启动冒烟测试**：把包解压到临时根目录，使用临时 `XDG_CONFIG_HOME` 启动包内二进制；断言窗口标题为应用名、聊天界面出现、设置对话框可打开。
3. **持久化测试**：通过界面修改主题或语言，退出应用，使用同一临时 `XDG_CONFIG_HOME` 重新启动，断言设置保留；通过模拟 API 创建一条会话与消息，退出并重启，断言会话出现在侧边栏且内容仍可读取。
4. **聊天链路测试**：启动本地 mock server，通过测试构建把 API 地址指向该服务器；发送一条提问，断言用户消息、流式助手回复和停止按钮状态符合预期。
5. **外链测试**：在临时 `PATH` 中放置一个记录参数的 `xdg-open` 替身；从页面触发 `window.open` 一个 HTTP/HTTPS 地址，断言替身收到该地址，且没有创建新的 WebView 窗口。
6. **导出测试**：把 `XDG_CONFIG_HOME` 指向带临时下载目录配置的目录，触发历史导出，断言生成的 ZIP 出现在临时下载目录、文件名符合约定，并能被导入流程识别。如果 WebKitGTK 的 `blob:` 下载无法被稳定驱动，则把该场景降级为人工验收，并在测试报告中明确标注。
7. **单实例测试（可选）**：在已有实例运行时启动第二个进程，断言第二个进程在超时内退出；窗口聚焦在无头环境中难以稳定断言，因此只验证进程行为。

### 隔离与跳过

- 所有 GUI 测试使用临时 `XDG_CONFIG_HOME`，数据目录随之落到临时位置；测试结束删除。
- 聊天测试使用本地 mock server 与测试构建，不读取真实 API Key；生产包仍使用默认 API 地址。
- 没有 `tauri-driver`、`webkit2gtk-driver`、可用的 `DISPLAY`/`WAYLAND_DISPLAY` 或 WebDriver 客户端时，GUI 测试跳过并给出原因；包契约测试仍然运行。
- 测试命令应能从仓库根目录一次执行，并在失败时保留临时目录路径以便排查。

### 需要人工验证的项目

- 麦克风录音与回复朗读：需要真实音频设备、WebKitGTK 媒体流支持与系统权限，自动化测试只验证界面入口与降级错误。
- WebKitGTK 对 `blob:` 下载的实际行为；如果自动化无法稳定覆盖，按第 6 项降级为人工验收。
- Wayland 与 X11 的原生窗口行为、任务栏图标与 `StartupWMClass` 归组。
- 系统 WebKitGTK 大版本升级后的回归。
- 首次 Rust 编译与增量构建的实际耗时。

## Out of Scope

- Windows、macOS、Android、iOS 或其他移动端封装。
- AppImage、deb、rpm、Flatpak、Snap 或 AUR 发布。
- 自包含 WebKitGTK、切换回 Electron、PWA 或原生重写。
- 代码签名、公证、自动更新、崩溃上报与遥测。
- 云端同步、自动备份、跨设备迁移。
- 把 API Key 迁移到系统钥匙串或加密存储。
- 修改聊天协议、消息存储格式、界面设计或新增前端功能。
- 为浏览器已有历史数据做迁移；桌面应用从独立数据目录开始。
- 语音硬件兼容性保证与自动化语音测试。
- 窗口位置/大小记忆、托盘图标、系统通知、全局快捷键。
- CI 发布流程与自动化打包；无头 CI 所需的 Xvfb 也不在本次范围。

## Further Notes

- 已实测 DeepSeek API 对 `tauri://localhost` 的来源返回 `access-control-allow-origin: tauri://localhost`，并允许所需请求头，因此不需要代理层。
- 当前系统为 WebKitGTK 2.54.4、GTK 3.24.52、Rust 1.100；Tauri 2.13 的文档与打包器已确认支持 `pacman` target。
- Tauri 的 pacman bundler 生成的是 PKGBUILD 与预构建 `.tar.gz`，makepkg 再按系统 `PKGEXT` 产出 `.pkg.tar.zst`；默认包名会带 `-bin` 后缀，必须显式覆盖。
- WebView data directory 由 WRY 映射到 WebKit 的 base data/cache 与 Cookie 路径；IndexedDB 会落在该目录下。Tauri 自身的插件数据（本次不使用）可能仍使用默认应用目录。
- 官方 favicon 只有 225×225，图标由插值放大；如果后续获得官方矢量素材，只替换图标源文件，不改变包布局。
- 包未签名，`pacman -U` 安装的是本地构建产物；这适合本机自用，不适合公开分发。
- 数据目录名带点，是为了与包名解耦并避免显示名变化导致迁移；一旦用户开始使用，不应再改。
- 应用不修改前端 CSP；WebKitGTK 的安全警告或限制是本次有意识的取舍，后续可单独加固。
- 测试需要 `tauri-driver`、`webkit2gtk-driver` 与 WebDriver 客户端；当前机器尚未安装，首次运行测试前需要补齐。

## Comments

2026-12-08（父代理收尾）：

- 全部 7 张票据已实现并合并到集成分支 `spec/linux-desktop-app`：`0348921a` → `1b964fad` →
  `3c78da6d` → `dc7326eb` → `ac62a227` → `1c1b510a` → `ac8ffa0e` → `9dda2ffd`。
- 双轴代码审查（Standards / Spec）发现的问题已在 `9dda2ffd` 修复：非 ASCII 附件名保存、
  blob/麦克风断言过弱、`XDG_DOWNLOAD_DIR` 未覆盖、dev 导航、包内二进制启动测试、
  过期二进制误绿、版本单一来源、ADR 与格式检查范围。
- 未自动化项（需人工）：真实 `sudo pacman -U/-R`、应用菜单启动、真实 API Key 对话、
  麦克风录音与朗读；见 `docs/desktop/manual-acceptance.md`。
- 与 spec 的已知偏差（均为票面要求或父代理批准）：草稿文字持久化（票 03 要求）；
  `blob:`/`data:` 新建窗口用于附件预览（外链策略的例外）。
