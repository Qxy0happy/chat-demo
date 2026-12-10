# 选中追问与思考强度

Status: ready-for-agent

## Problem Statement

用户想就助手回答中的某一段继续提问时，只能手动复制、切换焦点、粘贴。回答中的表格、代码块和公式让选区处理更容易出错。现有“引用”已经表示来源 citation 与附件引用，新的“把选中段落带入下一轮提问”需要独立命名，避免混淆。

深度思考目前只有开/关两个状态。API 请求只发送 `thinking: { type: 'enabled' | 'disabled' }`，没有强度参数；DeepSeek 服务端按默认 `high` 处理。用户无法在低延迟与更强推理之间做取舍。

## Solution

在助手正文中选中文本后，选区附近出现“选中追问”浮动按钮。点击后把纯文本以 Markdown 引述块插入输入框的当前光标处，保留已有草稿；随后聚焦输入框，光标停在引述块之后。触摸屏使用同一套逻辑。

DeepThink 从一键开关改为菜单按钮。点击后弹出“深度思考开关 + 3 档强度滑块”，值为 `low` / `high` / `max`，默认 `high`，文案直接显示这三个值。请求在深度思考开启时带上 `output_config: { effort }`；关闭时不发送该字段。强度设置跨刷新、重启和切换会话保留。

## User Stories

1. 作为用户，我想选中助手回答中的一段文字，在选区旁看到“选中追问”，点击后把这段文字带入输入框。
2. 作为用户，我想在已有草稿的光标位置插入引述，而不是覆盖草稿或跳到末尾。
3. 作为用户，我想插入后直接聚焦输入框，光标位于引述块之后，可以立即写问题。
4. 作为用户，我想让引述保留换行，代码和表格的文字内容完整。
5. 作为用户，我不想在用户消息、思考步骤、工具步骤、跨消息选区、折叠选区或流式生成过程中看到这个按钮。
6. 作为用户，我想在滚动、改变窗口大小、按 Escape 或点击浮层外部时让按钮消失。
7. 作为触屏用户，我希望在系统选区稳定后也能看到并使用同一个按钮。
8. 作为键盘用户，我想用 Shift+方向键选中文字后通过 Tab 到达“选中追问”，并用 Escape 关闭浮层。
9. 作为屏幕阅读器用户，我想让“选中追问”按钮有可读的名称，并且不抢走当前焦点。
10. 作为用户，我想让插入的引述是普通 Markdown 文本，可以继续编辑或删除。
11. 作为用户，我想点击 DeepThink 打开一个菜单，里面既能开关深度思考，也能调整思考强度。
12. 作为用户，我想让强度滑块只在 `low`、`high`、`max` 三档之间停靠，并直接看到这三个值。
13. 作为用户，我想让强度设置在刷新、重启和切换会话后保留。
14. 作为用户，我想让深度思考关闭时滑块禁用并看到原因。
15. 作为用户，我想让请求真实携带当前强度；关闭深度思考时不要发送强度字段。
16. 作为用户，我想让重试和重新生成使用我此刻选择的强度，而不是第一次生成时的旧值。
17. 作为键盘用户，我想用 Enter 或 Space 打开 DeepThink 菜单，用方向键调整滑块，用 Escape 关闭菜单。
18. 作为屏幕阅读器用户，我想让开关暴露开/关状态，让滑块暴露当前档位。
19. 作为用户，我想让菜单在点击外部时关闭，关闭后焦点回到 DeepThink 按钮。
20. 作为用户，我想让智能搜索按钮保持现有一键开关行为，不被这次改动影响。
21. 作为维护者，我想保持“引用”专指来源 citation，不再用它描述选中段落。
22. 作为维护者，我想让引述格式和设置读写集中在一处，避免输入框与设置弹窗各维护一份。

## Implementation Decisions

### 术语

- **选中追问**：选区浮层上的动作名，中文“选中追问”，英文 “Ask about selection”。
- **引述**：插入输入框的 Markdown 引述块；代码与注释使用 “quote”。
- 不使用“引用”描述新功能；现有 `citation`、`Source`、附件引用的含义保持不变。

### 选中追问

**选区范围与触发**

- 只接受当前消息列表内、助手正文容器中的选区；用户消息、思考步骤、工具步骤不出现按钮。
- 助手正文容器沿用现有 Markdown 正文的稳定类名 `.ds-assistant-message-main-content`，不新增 DOM 结构。
- 选区必须非折叠，`Selection.toString().trim()` 非空；整段选区必须位于同一条助手消息内（`range.commonAncestorContainer` 的最近助手正文容器相同）。
- 流式生成中、导入历史中不显示；按钮出现后若开始流式生成则隐藏。
- 在 `mouseup`、`keyup`、`touchend` 和 `selectionchange` 后显示；`selectionchange` 使用约 150ms 防抖，避免拖动过程中闪烁。
- 在滚动、窗口尺寸变化、Escape、选区折叠或点击浮层外部时隐藏。

**浮层**

- 使用 portal 渲染到 `document.body`，`position: fixed`，不参与消息流布局。
- 位置取 `range.getBoundingClientRect()`：优先放在选区上方 8px，水平居中并夹在视口内；上方空间不足时放在下方。
- 浮层是一个真实 `<button type="button">`，带 `aria-label`，可 Tab 到达；不主动抢焦点。
- 触屏上等待选区柄稳定后再显示；需要人工在 iOS/Android 上确认不与原生选择柄冲突。

**文本与引述格式**

- 使用 `Selection.toString()`，统一 `\r\n` 为 `\n`，去掉首尾空白，保留内部换行。
- 不做 DOM 到原始 Markdown 的映射：当前渲染器不保留源码区间，KaTeX、表格、代码高亮和 citation 都会改变 DOM；可靠映射需要改渲染器并引入源码位置，超出本次范围。
- citation 角标文本、表格单元格拼接结果可能出现在纯文本中，这是可接受的取舍。
- 引述格式：每行前缀 `> `；空行写成 `>`；末尾追加一个空行。示例：

  ```text
  > 平均时间复杂度 O(n log n)
  > 空间复杂度 O(log n) ~ O(n)
  ```

- 不截断长度；选区内容多长就插入多长。

**插入输入框**

- 在输入框当前 `selectionStart` / `selectionEnd` 处插入；如果输入框内有选中文字，用引述块替换该段；其余草稿保持不变。
- 输入框未聚焦时继续使用它保留的 selection 位置；没有可用位置时插到草稿末尾。
- 插入后 `requestAnimationFrame` 聚焦 textarea，把光标放到插入内容之后，并保证输入框可见。
- 使用一个轻量命令桥接：`quoteSelection(sessionId, text)` 写入待处理命令，`ChatInput` 订阅并在 session 匹配时消费；命令带自增 id，避免重挂载重复消费。不要用全局 DOM 查询直接改 textarea。
- 浮层点击后先捕获文本并隐藏，再清空浏览器选区；不提供复制动作。

**边界与不可用状态**

- 选区跨两个助手消息、或部分落在消息外：不显示。
- 选区只有空白：不显示。
- 输入框因导入历史被禁用：不显示。
- 输入框在移动端被隐藏（录音中）：不显示；录音结束后重新按选区计算。

### 思考强度

**数据模型与默认值**

- 类型：`ThinkingEffort = 'low' | 'high' | 'max'`。
- `settings` 新增 `thinkingEffort`，localStorage key 为 `chat-demo:thinking-effort`。
- 未保存、值非法或读取失败时回落到 `high`；默认值为 `high`，与 DeepSeek 当前默认一致。
- `setThinkingEffort` 写入 localStorage 并更新 zustand state。
- 强度不进入回复或历史归档；每次请求在发送时读取当前设置。

**DeepThink 菜单**

- 原 DeepThink 按钮从一键开关改为菜单按钮：点击打开浮层，不再直接切换。
- 浮层包含：
  - 一个 `role="switch"` 的深度思考开关，绑定现有 `thinking`。
  - 一个 3 停靠点的 `input[type=range]`，`min=0 max=2 step=1`，映射 `low` / `high` / `max`。
  - 当前值文案直接显示 `low`、`high`、`max`，不做中文翻译；旁边可用说明文字解释延迟与推理深度。
- 深度思考关闭时滑块保持可见但禁用，并显示“开启深度思考后生效”。
- 浮层通过 portal 定位在按钮上方；视口不足时放在下方；点击外部、Escape 关闭；打开时焦点进入浮层，关闭后返回按钮。
- 按钮保留开/关视觉状态，使用 `aria-haspopup="dialog"`、`aria-expanded`；浮层内开关使用 `role="switch"` 与 `aria-checked`。原 tooltip 改为说明“调整深度思考与强度”。
- 智能搜索按钮维持现有一键开关行为。
- 不在设置弹窗中重复放置强度滑块。

**请求与重试**

- `CreateMessageRequest` 增加可选字段：

  ```ts
  output_config?: { effort: ThinkingEffort }
  ```

- 请求构建在发起时读取 `useSettings.getState().thinkingEffort`，不要把强度快照进回复对象。
- 仅当该回复的 `initial.thinking` 为真时发送：

  ```json
  {
    "thinking": { "type": "enabled" },
    "output_config": { "effort": "low" }
  }
  ```

- 深度思考关闭时只发送 `thinking: { type: "disabled" }`，省略 `output_config`。
- 重试、重新生成、继续生成都走同一请求路径，因此使用**当前**滑块值；这是明确选择，与 `thinking`/`search` 的快照语义不同。
- 标题生成与主回复共用同一请求，开启深度思考时同样携带强度。
- 不修改历史归档 schema；`thinking_effort` 不进导出/导入格式。

### 模块与接口

- **设置服务**：定义 `ThinkingEffort`、localStorage key、默认值、读取校验与 `setThinkingEffort`。
- **API 类型**：为 `CreateMessageRequest` 增加 `output_config`。
- **聊天 store**：请求体读取当前 effort，且仅在 thinking 开启时携带；重试、重新生成、继续生成复用同一路径。
- **输入框**：DeepThink 菜单、滑块、引述命令消费；复用现有语音转写的光标插入逻辑。
- **消息列表**：渲染选区浮层，传入当前 session、助手正文范围与禁用状态。
- **引述模块**：集中 `formatQuote` 与命令 store；格式化逻辑不散落在组件中。
- **i18n**：新增 `askAboutSelection`、`thinkingEffort`、`thinkingEffortHint` 与菜单按钮说明；`low`/`high`/`max` 保持字面量。
- **浮层基础**：复用现有 anchored position 与 dismiss 逻辑、portal 与样式约定；不引入新依赖。

### 兼容与迁移

- `thinkingEffort` 是新增设置，旧版本没有该 key 时使用 `high`，不需要迁移脚本。
- 现有 `thinking` 开关的存储 key 与语义不变；DeepThink 菜单只是改变交互入口。
- 导出/导入的历史归档不新增字段；旧归档在新版本中仍可读取。
- 不修改后端、API 服务或 mock 协议之外的行为。

## Testing Decisions

### 测试缝

采用单一最高层缝：**Playwright server 构建**（`pnpm test:chat`）。测试启动 Wails `-tags server` 二进制，页面从固定源加载真实前端产物，并连接本地 mock API。该缝同时覆盖：

- DeepThink 菜单与滑块的真实 React 事件、焦点和 localStorage 持久化；
- 请求体的线上格式（`thinking` 与 `output_config`）；
- 助手正文选区、浮层定位、引述插入与光标位置；
- 现有聊天流的回归（流式、停止、刷新后会话保留）。

扩展同一套 mock API，使其记录解析后的 `POST /anthropic/v1/messages` 请求体，供测试断言；不新增前端单元测试框架，不为 React 组件另设测试缝。纯函数（引述格式化、设置解析）通过 UI 集成路径间接覆盖，避免第二个测试缝。

### 好测试的标准

- 只断言外部可观察行为：按钮是否出现、输入框内容与光标、菜单状态、localStorage、发往 mock API 的请求体。
- 不直接调用 React 组件内部函数，不断言私有状态、函数名或完整 DOM 快照；只依赖稳定的语义角色、`aria-*`、现有正文类名与请求字段。
- 不依赖真实 API Key、真实网络、真实用户数据目录或真实下载目录。
- 每个测试使用独立浏览器上下文；mock 请求按唯一 prompt 过滤，测试之间不共享 localStorage 与会话状态。
- 对时间敏感的行为使用轮询断言，不用固定长时间等待；流式用例沿用现有的“内容长度增长”判定。
- 触屏选择柄、浮层在极端缩放下的视觉位置等无法稳定自动化的行为，明确列为人工验收，不写成容易失效的自动断言。

### 测试工具与先例

- 先例一：现有聊天 Playwright 用例已经覆盖设置弹窗填写 API Key、流式回复、停止生成、刷新后会话保留与 CORS 来源断言；新增用例沿用同一 `beforeAll`/`afterAll`、临时 XDG 目录与 server 启动方式。
- 先例二：本地 mock API已经记录方法、路径与 Origin，并按 Anthropic 兼容协议返回 SSE；本次在解析请求体后把 `body` 一并记入 `requests`，不改变协议行为。
- Playwright 配置固定 `workers: 1`、Chromium headless、1600×1000 视口；选区与浮层用例沿用该视口，避免多视口组合增加不稳定因素。
- 现有 `pnpm type`、`pnpm lint` 与 `pnpm test:chat` 是本次的验证入口；不新增 Go 测试，因为后端没有行为变化。

### 测试范围

1. **请求携带强度**：配置 mock API Key，打开 DeepThink 菜单，开启开关，把滑块设为 `low`，发送消息；断言 mock 收到的请求体包含 `thinking.type === 'enabled'` 与 `output_config.effort === 'low'`。
2. **关闭时不携带强度**：关闭开关，发送消息；断言请求体为 `thinking.type === 'disabled'` 且没有 `output_config`。
3. **强度持久化**：设置 `max`，刷新页面并重新打开菜单；断言滑块仍为 `max`，localStorage 中为对应值。
4. **菜单可访问性与禁用态**：断言开关的 `aria-checked` 随状态变化；关闭深度思考时滑块禁用并显示提示；点击外部或按 Escape 关闭菜单，焦点回到 DeepThink 按钮。
5. **选中追问出现**：在助手正文中选中一段文字，断言“选中追问”出现；点击后断言 textarea 中出现 `> ...` 引述块，已有草稿保留，光标位于引述之后。
6. **不应出现的情况**：用户消息选区、折叠选区、无选区、跨消息选区、流式生成中均不出现按钮。
7. **键盘路径**：用 Shift+方向键选中文字后通过 Tab 到达按钮，按 Enter 插入；按 Escape 关闭浮层。
8. **重试使用当前强度**：发送一条开启深度思考的消息，改变滑块后触发重新生成或重试；断言新请求使用新的 `output_config.effort`，而不是第一次生成时的值。若重试入口在当前 UI 中无法稳定驱动，则该用例降级为人工验收并在测试说明中标注。

### 隔离与跳过

- 每个测试使用独立浏览器上下文；server 与 mock API 在套件内共享，但请求按唯一 prompt 过滤，避免前一个用例的请求干扰断言。
- server 使用临时 `HOME`、`XDG_DATA_HOME`、`XDG_CACHE_HOME`、`XDG_CONFIG_HOME`，测试结束删除；不读取或写入真实用户数据。
- 没有构建好的 server 二进制时，`pnpm test:chat` 会先执行 `build:gui:server`；缺少 Chromium 时按现有说明安装，不新增跳过逻辑。
- 触屏与原生窗口相关行为不在自动套件中伪造；在人工清单中记录。

### 需要人工验证的项目

- iOS Safari 与 Android Chrome 上，系统选区柄稳定后“选中追问”的位置、点击命中与不与原生菜单冲突。
- 浮层在滚动容器、移动端底部输入框、页面缩放与视口边缘处不被裁剪或遮挡。
- 真实 DeepSeek 服务接受 `output_config`，并确实按 `low`/`high`/`max` 改变推理行为；自定义兼容服务可能忽略该字段。
- DeepThink 菜单在真实键盘操作与屏幕阅读器下的焦点顺序、开关播报与滑块值播报。

## Out of Scope

- 从渲染后的 DOM 还原原始 Markdown 选区；表格/代码围栏的结构化引述。
- 独立“引述”上下文块、消息模型或请求结构中的引用对象。
- 设置弹窗中的第二份强度滑块；输入框与设置两处同时维护。
- 5 档强度、`budget_tokens`、自定义 token 预算。
- 将强度快照进回复或历史归档。
- 选中浮层的复制、朗读、搜索等其他动作。
- 修改“引用”现有的来源 citation 与附件引用语义。
- 后端、API 服务或 mock 协议之外的改动。

## Further Notes

### 验收标准

- 在助手正文中选中任意非空文本，选区附近出现“选中追问”；点击后输入框在当前光标处出现 `> ` 开头的引述块，草稿未被覆盖，焦点和光标位置正确。
- 用户消息、跨消息选区、折叠选区、流式生成和导入历史时不出现按钮。
- 触屏选择稳定后能看到并点击按钮；不与原生选择柄明显冲突。
- 点击 DeepThink 打开菜单，菜单内开关能开关深度思考，滑块能在 `low`/`high`/`max` 三档间切换；关闭时滑块禁用并有提示。
- 刷新或重启后强度设置保留；默认 `high`。
- 深度思考开启时，请求体包含对应的 `output_config.effort`；关闭时不包含。
- 重试/重新生成使用当前滑块值。
- `pnpm type`、`pnpm lint`、`pnpm test:chat` 通过；新增 Playwright 用例在 server 构建上通过。

### 风险与取舍

- 触屏上的浮层位置依赖浏览器的 `selectionchange` 时机；iOS Safari 与 Android Chrome 需要人工确认。
- 浮层使用 fixed + portal，必须验证在滚动容器、移动端底部输入框和缩放下不被裁剪。
- `Selection.toString()` 会丢失表格与代码块结构，且可能带上 citation 数字；这是纯文本方案的已知取舍。
- 服务端必须接受 `output_config`。DeepSeek 文档确认 Anthropic 格式的强度控制为 `output_config.effort = low | high | max`，默认 `high`；自定义兼容服务可能忽略该字段。
- 当前强度在请求时读取，重试不是完全可复现的旧条件；这是产品选择。
- 本次只写 spec，不实现。实现时优先复用 `ChatInput` 现有的语音光标插入逻辑与 `MessageList` 的滚动/移动端布局。

### 参考

- DeepSeek Thinking Mode: <https://api-docs.deepseek.com/guides/thinking_mode>
- DeepSeek Messages API: <https://api-docs.deepseek.com/api/create-message>
- 现有实现：设置服务、API 协议类型、聊天 store、`ChatInput`、`MessageList`、消息渲染组件。
- 现有测试：聊天 Playwright 套件、mock API、Playwright 配置。

## Comments

2026-12-10：设计讨论完成。确认了光标插入、助手正文、纯文本、文案“选中追问”、3 档 `low/high/max`、输入框 DeepThink 菜单、当前强度用于重试、触屏支持。因上下文窗口限制，本次只落 spec，未实现。

2026-12-10：按 to-spec 流程重整，确认采用单一 Playwright server 构建测试缝，不新增前端单元测试框架；测试范围包含请求载荷、持久化、菜单可访问性、选区浮层与引述插入。
