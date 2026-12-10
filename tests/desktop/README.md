# 桌面壳测试

桌面壳的自动化分四层，全部不需要真实桌面；涉及窗口的原生用例在 gamescope headless 下运行。

| 命令                | 覆盖范围               | 说明                                                                                                            |
| ------------------- | ---------------------- | --------------------------------------------------------------------------------------------------------------- |
| `pnpm test:desktop` | Go 单元测试            | 下载目录解析、文件名校验、重名追加、`/api/download` 端点、外链 URL 校验                                         |
| `pnpm test:chat`    | Playwright（Chromium） | Wails `-tags server` 构建 + mock API；流式回复、停止生成、刷新后会话保留、CORS 来源                             |
| `pnpm test:gui`     | 原生冒烟               | gamescope headless 启动真实二进制；数据目录落在 `$XDG_DATA_HOME/deepseek-chat-demo`；第二次启动交给单实例并退出 |
| `pnpm test:package` | 包契约                 | `pnpm build:gui` 后运行 makepkg，检查 `.PKGINFO`、依赖、图标、桌面入口与许可证                                  |

前置条件：Go 1.26+、`gamescope`、`makepkg`/`fakeroot`、`bsdtar`、`desktop-file-validate`，以及 Playwright 的 Chromium：

```sh
pnpm exec playwright install chromium
```

`test:chat` 会先执行 `build:gui:server`，把 mock 前端嵌入 server 二进制；mock API 固定监听
`127.0.0.1:8787`，Wails server 固定监听 `localhost:8091`。两者都使用临时 XDG 目录，不接触真实用户数据。

原生壳中无法由 server 构建覆盖的行为（真实窗口标题与任务栏分组、系统浏览器、下载落点、PDF/图片预览窗口、
麦克风、包安装）记录在 `docs/desktop/wails-acceptance.md` 的人工清单中。

Wails CLI 用户也可以运行 `wails3 task test` / `wails3 task test:package`；它们只是上述 pnpm 脚本的入口。
