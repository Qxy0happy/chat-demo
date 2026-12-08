# chat-demo

[English](README.md) | 简体中文

基于 DeepSeek API 的静态聊天示例。无需应用后端，浏览器直接请求配置的 API 服务。

点击 [在线体验](https://deepseek-ai.github.io/chat-demo/) 即可使用，也可以前往 [Releases](https://github.com/deepseek-ai/deepseek-chat-demo/releases) 下载压缩包，解压后双击 `index.html` 在本地使用，无需安装或构建。首次使用时，请在设置中填写 API Key。

## 运行

准备 Node.js 22.12+ 和 pnpm：

```sh
git clone https://github.com/deepseek-ai/chat-demo.git
cd chat-demo
pnpm install
pnpm dev
```

打开 <http://localhost:8090> 。

生成静态产物：

```sh
pnpm build
```

产物位于 `dist/`，可部署到静态服务器，也可直接打开 `dist/index.html`。直接打开时，浏览器和 API 服务需允许 `file://` 页面的存储与跨域请求。

## 桌面版（Arch Linux）

项目提供面向 Arch Linux 的 Tauri 2 桌面构建：界面由系统的 WebKitGTK WebView 渲染，从固定的 `tauri://localhost` 源加载，本地数据集中保存在独立目录中。

### 构建前提

- Node.js 22.12+ 与 pnpm。
- Rust 工具链（`rustup` 或发行版的 `rust` 包）。
- Arch 软件包 `webkit2gtk-4.1`、`gtk3`、`librsvg`、`xdg-utils`，以及提供 `makepkg` 与 `fakeroot` 的 `base-devel`：

  ```sh
  sudo pacman -S --needed base-devel gtk3 webkit2gtk-4.1 librsvg xdg-utils
  ```

- `tauri-driver` 与 `webkit2gtk-driver` 只用于运行桌面测试，构建和使用应用不需要它们。

### 构建与打包

```sh
pnpm install
pnpm tauri build --bundles pacman

mkdir -p /tmp/chat-demo-pkg
cd src-tauri/target/release/bundle/pacman
PKGDEST=/tmp/chat-demo-pkg makepkg -f
```

`pnpm tauri build` 会先执行 `pnpm build`，再编译 Rust 二进制。首次 Release 编译较慢，增量构建明显更快。`makepkg` 会把 `deepseek-chat-demo-0.1.4-1-x86_64.pkg.tar.zst` 写入显式指定的 `PKGDEST`。请始终显式设置该变量，因为系统的 `makepkg.conf` 可能把产物重定向到其他位置（部分环境是 `~/packages`）。

### 安装与启动

```sh
sudo pacman -U deepseek-chat-demo-0.1.4-1-x86_64.pkg.tar.zst
```

安装后从应用菜单启动 **DeepSeek Chat Demo**。包内声明了 `gtk3`、`webkit2gtk-4.1`、`librsvg` 与 `xdg-utils`，缺少运行库时 pacman 会拒绝安装。包未签名且为本地构建，因此使用本地 `pacman -U` 安装，不发布到 AUR。

### 数据与备份

会话与附件保存在 IndexedDB，设置（包括 API Key）保存在 localStorage，二者都位于：

```text
~/.config/local.deepseek-chatdemo
```

设置了 `XDG_CONFIG_HOME` 时，目录为 `$XDG_CONFIG_HOME/local.deepseek-chatdemo`。源与数据目录都跨升级保持不变。

备份使用 **设置 → 数据 → 导出所有历史对话**（ZIP），恢复使用 **导入历史对话**。卸载后如需手动清理，删除上述目录。

### 卸载

```sh
sudo pacman -R deepseek-chat-demo
```

卸载不会删除数据目录，重新安装后可以继续使用。如需全新状态，请手动删除该目录。

### 已知限制

- 没有托盘图标、系统通知、全局快捷键或自动更新。包未签名，仅适合本机自用，不适合公开分发。
- API Key 以明文保存在数据目录的 localStorage 中，未接入系统钥匙串。
- 语音输入与回复朗读取决于发行版 WebKitGTK 的构建、音频设备和 API Key（朗读）。媒体采集或播放不可用时，应用显示原有错误提示并继续运行；自动化测试只覆盖权限路径，不覆盖真实音频。
- WebKitGTK 不会为 `blob:` URL 触发原生下载事件（在 2.54.4 上实测）。桌面壳因此通过仅在 Tauri 环境启用的 `save_download` 命令把历史导出与附件写入系统下载目录（`XDG_DOWNLOAD_DIR`，未配置时为 `~/Downloads`）。浏览器构建仍走普通的 `<a download>` 路径。
- HTTP/HTTPS 外链通过 `xdg-open` 交给默认浏览器；其他协议一律拒绝，也不会创建新的 WebView 窗口。
- Wayland 与 X11 均受支持；任务栏与 Alt-Tab 分组依赖桌面入口中的 `StartupWMClass=deepseek-chat-demo`。在带分数缩放的 Xwayland 下，原生 WebDriver 点击可能偏移，自动化测试已针对这一点处理。
- 应用必须针对本机安装的 WebKitGTK 构建；WebKitGTK 大版本升级后，请先重跑桌面测试再依赖该构建。

## 功能

- 多会话、自动标题、重命名与删除；编辑提问、重新生成和切换消息分支。
- 流式回答、深度思考、智能搜索、链接阅读与来源引用；支持停止和符合条件的继续生成。
- 附件上传、粘贴与拖拽，语音输入和回复朗读；移动端录音时输入框首行显示实时频谱。
- Markdown、代码高亮、KaTeX 公式和 Mermaid 图表。
- 简体中文与英文、浅色与深色主题、移动端布局、位置设置、历史导入导出。

## 数据

API Key 和设置保存在浏览器 localStorage，会话及附件原件保存在 IndexedDB，本地数据按浏览器用户配置和站点源（origin）隔离。发送对话、上传附件和使用语音功能时，相应内容会提交给配置的 API 服务。

设置中的历史导入导出使用 ZIP 格式。导入会在确认并校验成功后替换全部本地会话和附件；导出包含会话与本地可用的图片原件，不包含 API Key、设置或非图片附件原件。格式与保留范围见[历史导入导出](src/services/chat/history/README.md)。

设置 → 数据管理 → 删除所有对话，会在确认后清空全部本地会话、附件原件和未发送的草稿，停止正在生成的回复并回到新对话。API Key 和其他设置保留，已上传到 API 服务的文件不受影响。

## 开发

| 命令          | 用途                |
| ------------- | ------------------- |
| `pnpm dev`    | 启动开发服务器      |
| `pnpm build`  | 构建到 `dist/`      |
| `pnpm type`   | TypeScript 类型检查 |
| `pnpm lint`   | oxlint 检查         |
| `pnpm format` | oxfmt 格式化        |

[rspack.config.ts](rspack.config.ts) 默认连接 `https://api.deepseek.com`。`createConfig({ apiOrigin, devServer })` 支持自定义 API 地址和开发服务器代理。

聊天默认使用 `deepseek-flash`，通过 Anthropic 兼容的 Messages / Files API 通信；语音使用 ASR / TTS 接口。请求使用搜索、链接阅读、标题和 `latest_reminder` 等扩展，接入服务需支持相应能力。附件实际支持的格式以服务端校验为准。

```text
src/
  app/                 应用布局、主题与全局样式
  components/          聊天、设置、Markdown 等界面组件
  i18n/                中英文文案
  services/
    api/               API 请求、SSE 与协议类型
    chat/              会话、消息分支、本地存储与历史导入导出
    markdown/          Markdown 解析、代码高亮与图表
    speech/            录音与朗读
  utils/               通用工具
```

## 许可证

[MIT](LICENSE)。构建会将许可证复制到 `dist/LICENSE`，分发时请一并保留；第三方依赖遵循各自的许可证。
