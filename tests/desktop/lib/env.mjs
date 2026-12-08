import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, statSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

/** 仓库根目录；所有路径都从这里派生，命令可从任意 cwd 调用。 */
export const repoRoot = join(import.meta.dirname, '..', '..', '..')
export const binaryPath = join(repoRoot, 'src-tauri', 'target', 'debug', 'deepseek-chat-demo')
/** 聊天测试专用构建：指向 mock API 的前端，放在独立 CARGO_TARGET_DIR 避免覆盖生产调试二进制。 */
export const mockBinaryPath = join(
  repoRoot,
  'src-tauri',
  'target',
  'mock',
  'debug',
  'deepseek-chat-demo'
)

/** 与 Rust 侧约定的数据目录名：$XDG_CONFIG_HOME/local.deepseek-chatdemo。 */
export const dataDirectoryName = 'local.deepseek-chatdemo'

/**
 * 构建二进制的输入。任一文件比二进制新时说明产物过期，需要重新运行
 * `build:gui` / `build:gui:mock`，否则测试可能拿着旧代码得到假绿。
 */
const buildInputs = [
  join(repoRoot, 'src'),
  join(repoRoot, 'rspack.config.ts'),
  join(repoRoot, 'rspack.test.config.ts'),
  join(repoRoot, 'src-tauri', 'src'),
  join(repoRoot, 'src-tauri', 'Cargo.toml'),
  join(repoRoot, 'src-tauri', 'tauri.conf.json'),
]

const newestMtime = (path) => {
  if (!existsSync(path)) {
    return 0
  }
  const stats = statSync(path)
  if (!stats.isDirectory()) {
    return stats.mtimeMs
  }
  let newest = 0
  for (const name of readdirSync(path)) {
    newest = Math.max(newest, newestMtime(join(path, name)))
  }
  return newest
}

/** 二进制缺失，或任一构建输入比它新时返回 true。 */
export const needsRebuild = (binary) => {
  if (!existsSync(binary)) {
    return true
  }
  const builtAt = statSync(binary).mtimeMs
  return buildInputs.some((path) => newestMtime(path) > builtAt)
}

const which = (name) => {
  try {
    return execFileSync('which', [name], { encoding: 'utf8' }).trim() || null
  } catch {
    return null
  }
}

export const tauriDriverPath =
  process.env.CHAT_DEMO_TAURI_DRIVER ??
  which('tauri-driver') ??
  join(homedir(), '.cargo', 'bin', 'tauri-driver')
export const webkitDriverPath = process.env.CHAT_DEMO_WEBKIT_DRIVER ?? '/usr/bin/WebKitWebDriver'

/** 返回 GUI 测试无法运行的原因；null 表示可以运行。 */
export const guiSkipReason = () => {
  if (!process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) {
    return 'GUI tests need DISPLAY or WAYLAND_DISPLAY'
  }
  if (!existsSync(tauriDriverPath)) {
    return `tauri-driver not found at ${tauriDriverPath}`
  }
  if (!existsSync(webkitDriverPath)) {
    return `WebKitWebDriver not found at ${webkitDriverPath}`
  }
  return null
}

const canQueryX11 = (env) => {
  try {
    execFileSync('xprop', ['-root', '_NET_CLIENT_LIST'], {
      env,
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 3000,
    })
    return true
  } catch {
    return false
  }
}

let cachedX11Env
/**
 * 供 `xprop` 检查窗口标题的 X11 环境。优先使用现有 XAUTHORITY；
 * Wayland 会话下的 Xwayland 常把 cookie 放在 XDG_RUNTIME_DIR/xauth_*。
 * 无法访问 X11 时返回 null（Wayland 下仍可运行应用，只是无法用 xprop 验证标题）。
 */
export const x11Env = () => {
  if (cachedX11Env !== undefined) {
    return cachedX11Env
  }
  const base = { ...process.env, GDK_BACKEND: 'x11' }
  if (canQueryX11(base)) {
    cachedX11Env = base
    return cachedX11Env
  }
  if (!process.env.DISPLAY) {
    cachedX11Env = null
    return cachedX11Env
  }
  const runtimeDir = process.env.XDG_RUNTIME_DIR ?? `/run/user/${process.getuid()}`
  const candidates = existsSync(runtimeDir)
    ? readdirSync(runtimeDir)
        .filter((name) => name.startsWith('xauth_'))
        .map((name) => join(runtimeDir, name))
    : []
  for (const candidate of candidates) {
    const env = { ...base, XAUTHORITY: candidate }
    if (canQueryX11(env)) {
      cachedX11Env = env
      return cachedX11Env
    }
  }
  cachedX11Env = null
  return cachedX11Env
}

/**
 * X11 上是否有窗口管理器。headless Xwayland（如 gamescope headless）没有窗口管理器，
 * `_NET_CLIENT_LIST` 不存在或为空，`xprop` 仍能访问 X11；此时窗口标题无法按客户端列表查找，
 * 调用方应以明确的 skip 原因跳过，而不是让标题断言超时失败。
 */
export const hasWindowManager = (env) => {
  try {
    const list = execFileSync('xprop', ['-root', '_NET_CLIENT_LIST'], {
      env,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 3000,
    })
    return /0x[0-9a-f]+/i.test(list)
  } catch {
    return false
  }
}

/**
 * 应用窗口使用的环境。默认走当前 Wayland 会话：WebKitGTK 的 WebDriver 原生点击
 * 在 Wayland 下坐标一致；Xwayland 分数缩放时点击坐标会错位，只在需要 xprop
 * 读取窗口标题的用例里显式使用 X11，且这些用例用脚本点击。
 */
export const appEnv = (configHome, { x11 = false } = {}) => ({
  ...(x11 ? (x11Env() ?? process.env) : process.env),
  XDG_CONFIG_HOME: configHome,
})

export const createTempConfigHome = () => mkdtempSync(join(tmpdir(), 'chat-demo-gui-'))

export const realConfigHome = join(homedir(), '.config', dataDirectoryName)

/** 递归快照目录内容（相对路径 + 大小 + mtime）；用于断言真实配置目录未被改动。 */
export const snapshotDirectory = (root) => {
  const entries = []
  const walk = (directory, prefix) => {
    if (!existsSync(directory)) {
      return
    }
    for (const name of readdirSync(directory).sort()) {
      const full = join(directory, name)
      const stats = statSync(full)
      const relative = prefix ? `${prefix}/${name}` : name
      if (stats.isDirectory()) {
        entries.push(`${relative}/`)
        walk(full, relative)
      } else {
        entries.push(`${relative}:${stats.size}:${stats.mtimeMs}`)
      }
    }
  }
  walk(root, '')
  return entries
}

/** 在 X11 客户端列表中按 _NET_WM_NAME / WM_NAME 精确查找窗口，返回窗口 id 或 null。 */
export const findX11WindowByTitle = (env, title) => {
  try {
    const list = execFileSync('xprop', ['-root', '_NET_CLIENT_LIST'], {
      env,
      encoding: 'utf8',
    })
    const ids = [...list.matchAll(/0x[0-9a-f]+/g)].map((match) => match[0])
    for (const id of ids) {
      try {
        const props = execFileSync('xprop', ['-id', id, '_NET_WM_NAME', 'WM_NAME'], {
          env,
          encoding: 'utf8',
        })
        if (props.includes(`"${title}"`)) {
          return id
        }
      } catch {
        // 窗口可能在列举后关闭
      }
    }
  } catch {
    // 无法访问 X11
  }
  return null
}
