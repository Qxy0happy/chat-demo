# 应用数据放在独立的数据目录，并通过 Tauri 自定义协议固定源

会话与附件存于 IndexedDB，设置存于 localStorage，这些存储按**固定源**隔离。为保证应用升级、包名或显示名变化后数据仍可读取，页面始终从 `tauri://localhost` 加载，WebView 的 data directory 显式设为 `~/.config/local.deepseek-chatdemo`；测试通过设置 `XDG_CONFIG_HOME` 使用隔离目录。备份依赖现有 ZIP 导出，不实现自动备份或跨设备同步。

考虑过的选项：

- **Tauri 默认数据目录**：位于 `~/.local/share/<identifier>`，与标识符耦合；显式目录让数据位置可预测，也保留先前约定的路径。
- **`file://` 加载**：实现更少，但源与存储行为不稳定，且无法获得 Tauri 的安全上下文。
- **自动备份或同步**：需要额外的调度、冲突处理或服务端，超出本地自用范围。

后果：固定源与数据目录一旦投入使用就不应更改；API Key 仍以明文保存在该目录的 localStorage 中，只适合本机自用。Tauri 的 WebView data directory 同时承载 WebKit 的缓存、Cookie 与 IndexedDB。

该决策已接受并已实施：固定源由 `src-tauri/src/lib.rs` 中的 `is_app_url` 与 WebView 构建保证，数据目录由 `data_directory` 显式指定；GUI 测试在临时 `XDG_CONFIG_HOME` 下验证 localStorage 落在 `local.deepseek-chatdemo` 且真实用户目录未被改动（票据 03），实测记录见 `docs/desktop/manual-acceptance.md`。
