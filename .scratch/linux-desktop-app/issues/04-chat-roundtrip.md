# 04: 在 WebView 内跑通聊天链路

**What to build:** 证明现有聊天前端在 WebKitGTK 与 Tauri **固定源**下能完成一次真实链路。利用现有构建配置的 `apiOrigin` 注入口，构建一个指向本地 mock server 的测试前端，再走同一套 Tauri 构建流程；mock server 处理 CORS 预检、模型校验与 Anthropic 兼容 SSE。测试通过 WebDriver 发送提问，看到流式回复，重启后仍能看到该会话与消息。生产构建继续使用默认 API 地址。

**Blocked by:** 03

**Status:** resolved

- [x] 测试构建把 API 地址指向本地 mock server；生产构建仍使用 `https://api.deepseek.com`。
- [x] mock server 能处理预检、模型请求与消息 SSE，不需要真实 API Key 或外网。
- [x] 发送一条提问后，用户消息与流式助手回复都出现在界面中。
- [x] 生成期间停止按钮可用，停止后状态符合现有前端行为。
- [x] 使用同一临时 `XDG_CONFIG_HOME` 重启后，会话出现在侧边栏，消息仍可读取。
- [x] 聊天测试运行在 03 建立的 WebDriver 测试缝中，不引入 Playwright 或 Chromium。

## Comments

2026-12-08：已实现并合并（`dc7326eb`）。

- 测试构建 `rspack.test.config.ts`（`createConfig({ apiOrigin, outputPath })` → `dist-test`），
  `build:gui:mock` 使用独立 `CARGO_TARGET_DIR`；生产构建仍注入 `https://api.deepseek.com`。
- mock server：CORS/OPTIONS、`GET /models`、`POST /anthropic/v1/messages` SSE（含 title 扩展与人为延迟）。
- `pnpm test:chat` 1/1：配置 Key（经 `/models` 校验）→ Enter 发送 → 用户消息、增量流、
  停止按钮与停止后不再增长 → 同 XDG 重启后会话与消息仍可读取；mock 收到 Origin `tauri://localhost`。
