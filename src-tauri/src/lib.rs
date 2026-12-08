use std::{env, fs, io, path::PathBuf};
use tauri::{WebviewUrl, WebviewWindowBuilder};

/// WebView 的数据目录：`$XDG_CONFIG_HOME/local.deepseek-chatdemo`，
/// 未设置 `XDG_CONFIG_HOME` 时回落到 `~/.config/local.deepseek-chatdemo`。
/// 目录名与应用标识、显示名解耦，升级或改名后存储位置保持不变。
fn data_directory() -> io::Result<PathBuf> {
    let config_home = match env::var_os("XDG_CONFIG_HOME") {
        Some(value) if !value.is_empty() => PathBuf::from(value),
        _ => match env::var_os("HOME") {
            Some(home) => PathBuf::from(home).join(".config"),
            None => {
                return Err(io::Error::new(
                    io::ErrorKind::NotFound,
                    "neither XDG_CONFIG_HOME nor HOME is set",
                ))
            }
        },
    };
    let directory = config_home.join("local.deepseek-chatdemo");
    fs::create_dir_all(&directory)?;
    Ok(directory)
}

/// 创建主窗口并启动事件循环。
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("DeepSeek Chat Demo")
                .inner_size(1200.0, 800.0)
                .min_inner_size(720.0, 480.0)
                .data_directory(data_directory()?)
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("failed to run DeepSeek Chat Demo");
}
