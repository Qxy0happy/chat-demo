use std::{
    env, fs, io,
    path::PathBuf,
    process::{Command, Stdio},
};
use tauri::{
    webview::{NewWindowResponse, PermissionKind, PermissionResponse},
    Manager, Url, WebviewUrl, WebviewWindowBuilder,
};

/// 应用页面的固定源。WebView 只允许在这个源内导航，菜单、页内链接与刷新都不受影响。
/// `tauri:` 不是特殊协议，`Url::origin()` 会给出不透明源，因此按 scheme 与 host 判断。
const APP_SCHEME: &str = "tauri";
const APP_HOST: &str = "localhost";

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

/// 页面是否仍在应用源内：只允许 `tauri://localhost`，刷新与页内相对链接都能通过。
/// `blob:` / `data:` 预览在 `on_new_window` 里单独放行，不经过这个判断。
fn is_app_url(url: &Url) -> bool {
    url.scheme() == APP_SCHEME && url.host_str() == Some(APP_HOST)
}

/// 用系统默认浏览器打开 `http`/`https` 链接。
///
/// 显式启动 `xdg-open` 而不是走插件的 `shell` 能力：桌面壳不启用 shell 权限，
/// 页面也没有任意 IPC；同时测试可以在 `PATH` 上放一个假的 `xdg-open` 来观察调用。
/// 子进程由后台线程回收，界面线程不等待浏览器退出。
fn open_in_system_browser(url: &Url) -> bool {
    if !matches!(url.scheme(), "http" | "https") {
        return false;
    }
    match Command::new("xdg-open")
        .arg(url.as_str())
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
    {
        Ok(mut child) => {
            std::thread::spawn(move || {
                let _ = child.wait();
            });
            true
        }
        Err(error) => {
            eprintln!("failed to open {url} in the system browser: {error}");
            false
        }
    }
}

/// 创建主窗口并启动事件循环。
pub fn run() {
    tauri::Builder::default()
        // 单实例插件必须最先注册：第二个进程启动时先由它接管并退出，
        // 之后才轮到窗口创建等其它初始化。
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .on_permission_request(|_webview, kind| match kind {
            // 语音输入需要录音；其余权限保持 WebKitGTK 的默认行为。
            PermissionKind::Microphone => PermissionResponse::Allow,
            _ => PermissionResponse::Default,
        })
        .setup(|app| {
            let window =
                WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                    .title("DeepSeek Chat Demo")
                    .inner_size(1200.0, 800.0)
                    .min_inner_size(720.0, 480.0)
                    .data_directory(data_directory()?)
                    .on_navigation(|url| is_app_url(url))
                    .on_new_window(|url, _features| match url.scheme() {
                        // 外链交给系统浏览器，始终拒绝创建 WebView 窗口。
                        "http" | "https" => {
                            open_in_system_browser(&url);
                            NewWindowResponse::Deny
                        }
                        // 页内附件预览使用的同源资源（Blob/Data URL）在应用窗口内打开。
                        "blob" | "data" => NewWindowResponse::Allow,
                        // mailto:、file:、ftp: 以及其它自定义协议一律拒绝。
                        _ => NewWindowResponse::Deny,
                    })
                    .build()?;

            #[cfg(target_os = "linux")]
            {
                use webkit2gtk::{SettingsExt, WebViewExt};
                // WebKitGTK 默认关闭媒体流；只有开启后 `getUserMedia` 才能申请麦克风。
                window.with_webview(|webview| {
                    if let Some(settings) = webview.inner().settings() {
                        settings.set_enable_media_stream(true);
                    }
                })?;
            }

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("failed to run DeepSeek Chat Demo");
}
