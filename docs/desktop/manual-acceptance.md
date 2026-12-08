# 桌面集成人工验收记录

记录日期：2026-12-08

被测二进制：`src-tauri/target/debug/deepseek-chat-demo`（由 `pnpm build:gui` 生成，嵌入当前 `dist/`）。
运行环境：Arch Linux，WebKitGTK 2.54.4，GTK 3.24.52，Wayland 会话（`WAYLAND_DISPLAY=wayland-1`）并带 Xwayland（`DISPLAY=:0`）。
数据目录：每个用例使用独立的临时 `XDG_CONFIG_HOME`，不接触真实用户配置。

## 已自动化覆盖

`pnpm test:gui` 在真实二进制上运行。以下行为由 `tests/desktop/links.gui.test.mjs` 断言，
不需要人工重复；结果为 2026-12-08 在本机的实测。

| 行为 | 断言方式 | 结果 |
| --- | --- | --- |
| http/https 外链交给系统浏览器 | 临时 `PATH` 中的假 `xdg-open` 把参数写入日志；真实点击 `target="_blank"` 链接 | 通过 |
| 外链不创建 WebView 窗口 | WebDriver 窗口句柄数量在点击前后一致 | 通过 |
| `mailto:` / `file:` 被拒绝 | 假 `xdg-open` 无调用、窗口句柄不变、页面 URL 不变 | 通过 |
| 主窗口不能离开应用源 | `location.href = 'https://example.com/...'` 后 `location.origin` 仍为 `tauri://localhost`，聊天输入框仍可用 | 通过 |
| 第二次启动退出 | 同一二进制、同一 XDG 环境再启动，约 60–170 ms 内以 0 退出，首个实例继续响应 | 通过 |
| 麦克风权限 | `navigator.mediaDevices.getUserMedia({ audio: true })` 返回成功流或可捕获错误，应用不崩溃、不空白 | 通过（本机返回成功流） |
| Blob 附件预览 | 真实点击 `blob:` 链接后出现第二个 WebView 窗口，正文为预览内容 | 通过 |

说明：脚本直接调用 `window.open(...)` 时没有用户手势，会被 WebKitGTK 的弹窗拦截，
因此测试与人工步骤都通过真实点击触发，与应用内引用链接（`CitationLink`）和附件预览的实际路径一致。

## 需要人工验证的项目

以下项目依赖真实音频设备、真实浏览器、桌面环境行为或网络，自动化测试无法替代。

### 1. 真实麦克风录音与语音转写

步骤：

1. 启动应用，在设置中填入有效 API Key。
2. 点击聊天输入框旁的麦克风按钮，允许录音（Rust 侧已自动允许麦克风权限）。
3. 对着麦克风说一句话，停止录音。

预期：出现录音状态与转写文本；无权限弹窗；应用不崩溃。
观察结果：**UNVERIFIED**。自动化只证明 `getUserMedia` 能取得音频流（本机 `ok: true`），
未验证真实口述、转写与网络请求。

### 2. 回复朗读

步骤：

1. 完成一轮对话，得到助手回复。
2. 点击回复上的朗读按钮。

预期：系统播放语音；没有设备或音频服务时给出前端错误提示且应用继续运行。
观察结果：**UNVERIFIED**。需要真实音频输出与有效 API Key。

### 3. 外链交给真实浏览器

步骤：在助手回复中点击一条引用链接（`CitationLink`），或在页面中打开任意 `target="_blank"` 的 http(s) 链接。

预期：默认浏览器打开该地址；应用窗口保持原页面，不新增 WebView 窗口。
观察结果：**UNVERIFIED**。自动化用假 `xdg-open` 断言了调用参数，未启动真实浏览器。

### 4. 单实例的聚焦与最小化恢复

步骤：

1. 启动应用，把主窗口最小化。
2. 保持应用运行，从应用菜单或终端再次启动同一个二进制。

预期：第二个进程立即退出；已有窗口取消最小化、显示并获得键盘焦点。
观察结果：**UNVERIFIED**（聚焦行为）。自动化只断言第二个进程以 0 退出、首个实例仍响应，
未验证窗口管理器下的最小化恢复与焦点。

### 5. Wayland / X11 窗口分组

步骤：

1. 分别登录 Wayland 会话与 X11 会话，从应用菜单启动。
2. 检查任务栏图标、Alt-Tab 分组是否与应用窗口一致，是否出现第二个无关图标。

预期：任务栏与 Alt-Tab 只有一项，图标使用包内图标。
观察结果：**UNVERIFIED**。自动化只在 X11 下用 `xprop` 验证窗口标题为 `DeepSeek Chat Demo`，
未验证任务栏分组与图标（`StartupWMClass=deepseek-chat-demo`）。

### 6. 无托盘菜单

步骤：启动应用，观察系统托盘区域；关闭主窗口。

预期：没有托盘图标；关闭窗口即退出应用，无后台驻留进程。
观察结果：**UNVERIFIED**（按设计不实现托盘；需人工确认桌面环境未残留图标）。

### 7. 安装包形态

步骤：用 `pacman -U` 安装本地包后从应用菜单启动，重复第 1–6 项。

预期：行为与 `pnpm build:gui` 生成的二进制一致，数据目录仍为 `~/.config/local.deepseek-chatdemo`。
观察结果：**UNVERIFIED**，属于打包票据（07）的验收范围。
