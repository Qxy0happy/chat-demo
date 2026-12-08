# 05: 外链、导航、单实例与麦克风降级

**What to build:** 完成桌面壳的系统集成。页面触发的 `window.open` 请求中，只有 HTTP/HTTPS 地址交给系统默认浏览器，其他协议拒绝且不创建新窗口；主窗口不能导航离开应用源。第二次启动应用时退出新实例并聚焦已有窗口。WebKit 请求麦克风时允许音频权限；如果发行版 WebKitGTK 不支持媒体流，保留前端错误提示，应用不崩溃、不出现空白窗口。

**Blocked by:** 03

**Status:** resolved

- [x] 从页面触发 `window.open('https://example.com')` 时，系统浏览器被调用，未创建新的 WebView 窗口。
- [x] 非 HTTP/HTTPS 协议被拒绝；主窗口不会导航到应用源之外。
- [x] 已有实例运行时再次启动，第二个进程在超时内退出，已有窗口获得焦点。
- [x] 支持媒体流的系统上，麦克风权限请求被允许；不支持时出现原有错误提示且应用继续运行。
- [x] 外链、协议拒绝与单实例行为有自动化测试；麦克风场景有明确的人工验收记录。

## Comments

2026-12-08：已实现并合并（`ac62a227`，审查修复 `9dda2ffd`）。

- `on_new_window`：http/https → `xdg-open` 子进程并 `Deny`；`blob:`/`data:` → `Allow`
  （附件预览，父代理批准的例外）；其他协议拒绝。`on_navigation` 仅放行应用源，
  debug 构建额外放行 devUrl（`http://localhost:8090`）。
- `tauri-plugin-single-instance` 首个注册，第二实例聚焦已有窗口；麦克风经 `on_permission_request`
  放行并开启 WebKit `enable-media-stream`。
- 6 个 GUI 用例：外链、协议拒绝、导航拦截、单实例退出、麦克风（断言 `ok===true`）、
  blob 预览（硬断言新窗口句柄与内容）。
- 真实麦克风录音、朗读、任务栏分组需人工，记录在 `docs/desktop/manual-acceptance.md`。
