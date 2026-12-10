# 01: DeepThink 菜单与思考强度

**What to build:** 用户点击输入框里的 DeepThink 按钮时打开一个菜单，而不是直接切换。菜单内有深度思考开关和三档强度滑块（`low` / `high` / `max`，默认 `high`）；选择会立即生效并跨刷新、重启和切换会话保留。深度思考开启时，主回复、标题生成、重试、重新生成与继续生成的请求都携带当前强度；关闭时不发送强度字段。

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] 点击 DeepThink 打开菜单，菜单内可开关深度思考，并用三档滑块选择 `low`/`high`/`max`；关闭时滑块禁用并显示原因。
- [ ] 强度设置在刷新页面、重启应用和切换会话后保留；未设置、值非法或读取失败时回落到 `high`。
- [ ] 深度思考开启时，请求体包含 `thinking.type: "enabled"` 与 `output_config.effort: "<当前值>"`；关闭时只发送 `thinking.type: "disabled"`，不包含 `output_config`。
- [ ] 重试、重新生成和继续生成使用发起请求时的当前强度，而不是首次生成时的旧值；标题生成与主回复共用同一强度。
- [ ] 菜单可用键盘打开和关闭，Escape 与点击外部均可关闭，关闭后焦点返回 DeepThink 按钮；开关与滑块暴露正确的 `aria` 状态。
- [ ] Playwright server 构建用例断言请求体、持久化与菜单状态；`pnpm type`、`pnpm lint`、`pnpm test:chat` 通过。
