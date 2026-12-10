# chat-demo

English | [简体中文](README.zh-CN.md)

A static chat demo powered by the DeepSeek API. No application backend is required: the browser connects directly to the configured API service.

You can [try the app online](https://deepseek-ai.github.io/chat-demo/) or download the archive from [Releases](https://github.com/deepseek-ai/deepseek-chat-demo/releases), extract it, and double-click `index.html` to use it locally without installation or a build. Enter your API key in Settings before your first chat.

## Getting started

Install Node.js 22.12+ and pnpm, then run:

```sh
git clone https://github.com/deepseek-ai/chat-demo.git
cd chat-demo
pnpm install
pnpm dev
```

Open <http://localhost:8090>.

To build the static site:

```sh
pnpm build
```

The output is written to `dist/`. Deploy it to a static web server or open `dist/index.html` directly. Opening the file directly requires browser support for storage on `file://` pages and an API service that permits their cross-origin requests.

## Desktop app (Arch Linux)

A Wails v3 desktop build is available for Arch Linux. It renders the same UI in the system WebKitGTK webview (GTK4/WebKitGTK 6.0), loads it from the fixed `wails://localhost` origin, and keeps all local data in one dedicated directory.

### Prerequisites

- Node.js 22.12+ and pnpm.
- Go 1.26+; the Wails v3 dependency is fetched by `go build`, so the `wails3` CLI is not required.
- Optional: the `wails3` CLI for `wails3 task`/`wails3 build`; the pnpm scripts work without it.
- Arch packages `gtk4`, `webkitgtk-6.0`, `librsvg`, and `xdg-utils`, plus `base-devel` for `makepkg` and `fakeroot`:

  ```sh
  sudo pacman -S --needed base-devel gtk4 webkitgtk-6.0 librsvg xdg-utils
  ```

- `gamescope`, `bsdtar`, `desktop-file-validate`, and Playwright's Chromium are only needed for the headless desktop tests.

### Build and package

```sh
pnpm install
pnpm build:gui

mkdir -p /tmp/chat-demo-pkg
cd packaging
PKGDEST=/tmp/chat-demo-pkg makepkg -f
```

`pnpm build:gui` runs `pnpm build`, copies the rspack output into `desktop/web`, and compiles the Go binary. Incremental builds take a few seconds. `makepkg` writes `deepseek-chat-demo-0.1.4-1-x86_64.pkg.tar.zst` to the explicit `PKGDEST`; always set it because a system `makepkg.conf` may redirect output elsewhere.

The repository also ships a thin `Taskfile.yml` for Wails CLI users:

```sh
wails3 task build
wails3 task package   # writes bin/deepseek-chat-demo-0.1.4-1-x86_64.pkg.tar.zst
```

The tasks delegate to the pnpm scripts and `packaging/PKGBUILD`; `wails3` is optional.

### Install and launch

```sh
sudo pacman -U deepseek-chat-demo-0.1.4-1-x86_64.pkg.tar.zst
```

Launch **DeepSeek Chat Demo** from the application menu. The package declares `gtk4`, `webkitgtk-6.0`, `librsvg`, and `xdg-utils`; pacman refuses to install it when a runtime library is missing. The package is unsigned and built locally, so installation is a local `pacman -U`; it is not published to the AUR.

### Data and backup

Conversations and attachments are stored in IndexedDB and settings (including the API key) in localStorage under:

```text
~/.local/share/deepseek-chat-demo
```

When `XDG_DATA_HOME` is set, the directory is `$XDG_DATA_HOME/deepseek-chat-demo` instead; the cache lives in `~/.cache/deepseek-chat-demo`. Both the origin and this directory are stable across upgrades.

The previous Tauri build used `~/.config/local.deepseek-chatdemo`; the Wails build does not read it. If the old app is still installed and you need its history, export it before deleting that directory.

Back up with **Settings → Data → Export all chats** (ZIP) and restore with **Import chat history**. To remove local data manually after uninstalling, delete the directory above.

### Uninstall

```sh
sudo pacman -R deepseek-chat-demo
```

Uninstalling keeps the data directory so a reinstall can continue where you left off. Delete it manually if you want a clean start.

### Known limitations

- No tray icon, notifications, global shortcuts, or auto-update. The package is not signed, so it is intended for local personal use, not public distribution.
- The API key is stored in plaintext in localStorage inside the data directory; no system keychain is used.
- Voice input and read-aloud depend on the distribution's WebKitGTK build, audio devices, and (for read-aloud) an API key. When media capture or playback is unavailable, the app shows its existing error and keeps running. Automated tests only cover the permission path, not real audio.
- WebKitGTK does not fire native download events for `blob:` URLs (measured on 2.54.4). The desktop shell exposes three narrow same-origin endpoints: `/api/external`, `/api/download`, and `/api/preview`. History exports and attachments are written to the system download directory (`XDG_DOWNLOAD_DIR`, falling back to `~/Downloads`); browser builds keep the normal `<a download>` path.
- HTTP/HTTPS links open in the default browser through Wails' `Browser.OpenURL`; other schemes are refused and no extra WebView window is created.
- Wayland and X11 are both supported. `ProgramName` plus `StartupWMClass=deepseek-chat-demo` keep taskbar/Alt-Tab grouping.
- The app must be built against the installed WebKitGTK; after a major WebKitGTK upgrade, re-run the desktop tests before relying on the build.

## Features

- Multiple conversations with automatic titles, renaming, and deletion; edit prompts, regenerate replies, and switch between message branches.
- Streaming replies, deep thinking, smart search, link reading, and source citations; stop generation or continue eligible replies.
- Upload, paste, or drag and drop attachments; use voice input and read replies aloud. A live audio spectrum appears in the first row of the input area while recording on mobile.
- Markdown, syntax highlighting, KaTeX math, and Mermaid diagrams.
- Simplified Chinese and English, light and dark themes, mobile layouts, location settings, and chat history import and export.

## Data and storage

Your API key and settings are stored in the browser's localStorage. Conversations and original attachments are stored in IndexedDB. Local data is isolated by browser profile and site origin. Sending messages, uploading attachments, and using speech features sends the relevant content to the configured API service.

History import and export in Settings use ZIP archives. After confirmation and successful validation, importing replaces all local conversations and attachments. Exports include conversations and locally available original images, but exclude API keys, settings, and original non-image attachments. See the [history import/export documentation (Chinese)](src/services/chat/history/README.md) for the archive format and preservation details.

Settings → Data → Delete all chats clears all local conversations, original attachments, and unsent drafts after confirmation. It stops ongoing replies and returns to a new chat. Your API key and settings are preserved; files already uploaded to the API service are not deleted.

## Development

| Command        | Description                                           |
| -------------- | ----------------------------------------------------- |
| `pnpm dev`     | Start the development server                          |
| `pnpm dev:gui` | Run the desktop shell against `pnpm dev` on port 8090 |
| `pnpm build`   | Build into `dist/`                                    |
| `pnpm type`    | Run TypeScript type checks                            |
| `pnpm lint`    | Lint with oxlint                                      |
| `pnpm format`  | Format with oxfmt                                     |

`pnpm dev:gui` expects `pnpm dev` to be running; the Wails asset server proxies to it so the page keeps the `wails://localhost` origin. `wails3 task dev` starts both processes together.

[rspack.config.ts](rspack.config.ts) uses `https://api.deepseek.com` by default. Use `createConfig({ apiOrigin, devServer })` to customize the API origin and development server proxy.

Chat uses `deepseek-flash` by default through Anthropic-compatible Messages / Files APIs. Speech features use ASR / TTS endpoints. Requests include extensions for search, link reading, titles, and `latest_reminder`, so the configured service must support the corresponding capabilities. Supported attachment formats are determined by server-side validation.

```text
src/
  app/                 Application layout, themes, and global styles
  components/          Chat, settings, Markdown, and other UI components
  i18n/                English and Chinese translations
  services/
    api/               API requests, SSE, and protocol types
    chat/              Conversations, message branches, storage, and history import/export
    markdown/          Markdown parsing, syntax highlighting, and diagrams
    speech/            Audio recording and read-aloud playback
  utils/               Shared utilities
```

## License

[MIT](LICENSE). The build copies the license to `dist/LICENSE`; include it when distributing the app. Third-party dependencies are subject to their own licenses.
