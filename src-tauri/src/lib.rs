use percent_encoding::percent_decode_str;
use std::{
    collections::HashMap,
    env, fs, io,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::{Arc, Mutex},
};
use tauri::{
    webview::{DownloadEvent, NewWindowResponse, PermissionKind, PermissionResponse},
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

/// 系统下载目录：优先 `XDG_DOWNLOAD_DIR`（来自 `user-dirs.dirs`），未配置时用 `$HOME/Downloads`。
/// 目录不存在时创建；创建失败会把下载请求取消，并在标准错误写明原因。
fn downloads_directory() -> io::Result<PathBuf> {
    let home = env::var_os("HOME")
        .map(PathBuf::from)
        .ok_or_else(|| io::Error::new(io::ErrorKind::NotFound, "HOME is not set"))?;
    let directory = configured_downloads_directory(&home).unwrap_or_else(|| home.join("Downloads"));
    fs::create_dir_all(&directory)?;
    Ok(directory)
}

/// 读取 `user-dirs.dirs` 中的 `XDG_DOWNLOAD_DIR`。文件缺失、值为空或恰好是 `$HOME`
/// （xdg-user-dirs 用它表示「未启用」）时返回 None。
fn configured_downloads_directory(home: &Path) -> Option<PathBuf> {
    let config_home = match env::var_os("XDG_CONFIG_HOME") {
        Some(value) if !value.is_empty() => PathBuf::from(value),
        _ => home.join(".config"),
    };
    let contents = fs::read_to_string(config_home.join("user-dirs.dirs")).ok()?;
    for line in contents.lines() {
        let Some((key, value)) = line.split_once('=') else {
            continue;
        };
        if key.trim() != "XDG_DOWNLOAD_DIR" {
            continue;
        }
        let value = value.trim().trim_matches(['"', '\'']);
        if value.is_empty() {
            return None;
        }
        let expanded = match value.strip_prefix("$HOME") {
            Some(rest) => home.join(rest.trim_start_matches('/')),
            None => PathBuf::from(value),
        };
        if expanded.as_os_str().is_empty() || expanded == home {
            return None;
        }
        return Some(if expanded.is_absolute() {
            expanded
        } else {
            home.join(expanded)
        });
    }
    None
}

/// 下载时保留 WebKit 建议的文件名；目标已存在时追加 ` (n)`，绝不静默覆盖。
fn unique_download_path(directory: &Path, file_name: &std::ffi::OsStr) -> PathBuf {
    let candidate = directory.join(file_name);
    if !candidate.exists() {
        return candidate;
    }
    let name = Path::new(file_name);
    let stem = name.file_stem().unwrap_or(file_name).to_string_lossy();
    let extension = name
        .extension()
        .map(|extension| format!(".{}", extension.to_string_lossy()))
        .unwrap_or_default();
    let mut counter = 1;
    loop {
        let candidate = directory.join(format!("{stem} ({counter}){extension}"));
        if !candidate.exists() {
            return candidate;
        }
        counter += 1;
    }
}

/// 从 WRY 给出的建议路径里取文件名；异常情况下退回 `download`。
fn download_file_name(destination: &Path) -> std::ffi::OsString {
    destination
        .file_name()
        .filter(|name| !name.is_empty())
        .map(|name| name.to_os_string())
        .unwrap_or_else(|| "download".into())
}

/// 只接受纯文件名：不能用分隔符跳出下载目录。
fn is_safe_file_name(name: &str) -> bool {
    !name.is_empty() && name != "." && name != ".." && !name.contains(['/', '\\', '\0'])
}

/// 页面触发的 blob: 下载在 WebKitGTK 上不会到达 `on_download`（已实测），
/// 因此导出历史与附件下载在桌面壳里把字节交给这个唯一命令，由 Rust 写入系统下载目录。
/// 正文是原始字节，文件名放在 `x-file-name` 请求头，避免大文件再经 JSON 编码。
/// 请求头只能是 ByteString，中文等非 ASCII 文件名由页面先 `encodeURIComponent`，
/// 这里解码后再做安全校验。
#[tauri::command]
fn save_download(request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("download payload must be raw bytes".into());
    };
    let name = request
        .headers()
        .get("x-file-name")
        .and_then(|value| value.to_str().ok())
        .and_then(|value| percent_decode_str(value).decode_utf8().ok())
        .filter(|name| is_safe_file_name(name))
        .ok_or_else(|| "missing or invalid download file name".to_string())?;
    let directory = downloads_directory()
        .map_err(|error| format!("cannot prepare the download directory: {error}"))?;
    let path = unique_download_path(&directory, std::ffi::OsStr::new(name.as_ref()));
    if let Err(error) = fs::write(&path, bytes) {
        // 写到一半失败时删除残留文件，不留下看似完整的空壳。
        let _ = fs::remove_file(&path);
        return Err(format!("cannot write {}: {error}", path.display()));
    }
    println!("saved download to {}", path.display());
    Ok(path.to_string_lossy().into_owned())
}

/// 统一处理 WebKitGTK 的下载事件：请求时把落点改到系统下载目录，结束时清理失败残留。
fn handle_download(event: DownloadEvent<'_>, pending: &Mutex<HashMap<String, PathBuf>>) -> bool {
    match event {
        DownloadEvent::Requested { url, destination } => {
            // 保留 WebKit 建议的文件名（`<a download>` 与附件原名都走这里），
            // 但落点统一放在系统下载目录。
            let file_name = download_file_name(destination);
            match downloads_directory() {
                Ok(directory) => {
                    let path = unique_download_path(&directory, &file_name);
                    if let Ok(mut pending) = pending.lock() {
                        pending.insert(url.to_string(), path.clone());
                    }
                    *destination = path;
                    true
                }
                Err(error) => {
                    eprintln!("failed to prepare the download directory for {url}: {error}");
                    false
                }
            }
        }
        DownloadEvent::Finished { url, path, success } => {
            let tracked = pending
                .lock()
                .ok()
                .and_then(|mut pending| pending.remove(&url.to_string()));
            match path.or(tracked) {
                Some(path) if success => println!("saved download to {}", path.display()),
                Some(path) => {
                    // 失败时删除残留的部分文件，避免留下看似完整的空壳。
                    match fs::remove_file(&path) {
                        Ok(()) => {}
                        Err(error) if error.kind() == io::ErrorKind::NotFound => {}
                        Err(error) => eprintln!(
                            "failed to remove partial download {}: {error}",
                            path.display()
                        ),
                    }
                    eprintln!("download failed: {url}");
                }
                None => eprintln!("download failed: {url}"),
            }
            true
        }
        _ => true,
    }
}

/// 页面是否仍在应用源内：只允许 `tauri://localhost`，刷新与页内相对链接都能通过。
/// 开发模式下 `tauri dev` 的页面来自本地 dev server，允许它的两个回环地址；
/// 发布构建仍只接受固定源，避免任意本地页面进入 WebView。
/// `blob:` / `data:` 预览在 `on_new_window` 里单独放行，不经过这个判断。
fn is_app_url(url: &Url) -> bool {
    if url.scheme() == APP_SCHEME && url.host_str() == Some(APP_HOST) {
        return true;
    }
    if cfg!(debug_assertions) {
        return matches!(
            (url.scheme(), url.host_str(), url.port()),
            ("http", Some("localhost" | "127.0.0.1"), Some(8090))
        );
    }
    false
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
        .invoke_handler(tauri::generate_handler![save_download])
        .setup(|app| {
            // 已选定的下载落点：失败时 WRY 不保证回报路径，用它清理写了一半的文件。
            let pending_downloads: Arc<Mutex<HashMap<String, PathBuf>>> =
                Arc::new(Mutex::new(HashMap::new()));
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
                    .on_download(move |_webview, event| handle_download(event, &pending_downloads))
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
