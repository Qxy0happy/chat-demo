import { rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { appEnv, binaryPath, createTempConfigHome, dataDirectoryName, x11Env } from './env.mjs'
import { startTauriDriver, stopTauriDriver, WebDriver } from './webdriver.mjs'

/** 界面没有 test id，选择器使用 role / aria-label / 可见文案（中英双语兼容）。 */
export const selectors = {
  dialog: '[role="dialog"]',
  dialogClose:
    '[role="dialog"] button[aria-label="Close"], [role="dialog"] button[aria-label="关闭"]',
  chatInput: 'textarea',
  settingsButton: "//button[.//span[normalize-space()='Settings' or normalize-space()='设置']]",
  themeDark:
    "//div[@role='radiogroup']//button[@role='radio' and (contains(normalize-space(.), 'Dark') or contains(normalize-space(.), '深色'))]",
  themeDarkSelected:
    "//div[@role='radiogroup']//button[@role='radio' and (contains(normalize-space(.), 'Dark') or contains(normalize-space(.), '深色')) and @aria-checked='true']",
  languageTrigger: "//button[@aria-label='Language' or @aria-label='语言']",
  languageZhOption: "//div[@role='option' and @lang='zh-CN']",
}

export const dataDirectory = (configHome) => join(configHome, dataDirectoryName)

/** 等页面加载完成且聊天输入框出现。 */
export const waitForApp = (driver) =>
  driver.waitUntil(
    async () => {
      try {
        return await driver.executeScript(
          `return document.readyState === 'complete' && !!document.querySelector('textarea')`
        )
      } catch {
        return false
      }
    },
    { description: 'application UI' }
  )

/**
 * 启动一个会话并把窗口调到桌面布局。WebKitWebDriver 下窗口尺寸按物理像素计算，
 * HiDPI 时 1200 物理像素会落进移动端断点（<768 CSS px），所以显式设置 CSS 尺寸。
 */
const startSession = async (driver, { desktop = true, binary = binaryPath } = {}) => {
  await driver.createSession(binary)
  if (desktop) {
    try {
      await driver.setWindowRect({ x: 0, y: 0, width: 1600, height: 1000 })
    } catch {
      // 窗口尺寸不是断言目标；失败时仍按当前尺寸运行
    }
  }
  await waitForApp(driver)
}

/** 首次启动且没有 API Key 时会自动打开设置；有 Key 时不会出现。 */
export const dismissStartupDialog = async (driver, { pointer = true } = {}) => {
  try {
    await driver.waitUntil(
      async () => (await driver.findElementsCss(selectors.dialog)).length > 0,
      { timeout: 2500, description: 'startup settings dialog' }
    )
  } catch {
    return
  }
  if (pointer) {
    await driver.click(await driver.findCss(selectors.dialogClose))
  } else if (!(await driver.clickScript('css selector', selectors.dialogClose))) {
    throw new Error('startup settings close button not found')
  }
  await driver.waitUntil(
    async () => (await driver.findElementsCss(selectors.dialog)).length === 0,
    { description: 'startup settings dialog closed' }
  )
}

export const openSettings = async (driver, { pointer = true } = {}) => {
  if (pointer) {
    await driver.clickXpath(selectors.settingsButton)
  } else if (!(await driver.clickScript('xpath', selectors.settingsButton))) {
    throw new Error('settings button not found')
  }
  await driver.waitUntil(async () => (await driver.findElementsCss(selectors.dialog)).length > 0, {
    description: 'settings dialog',
  })
}

/**
 * 一次 GUI 测试的完整夹具：临时 XDG_CONFIG_HOME、tauri-driver、应用会话。
 * 成功时删除临时目录；失败时保留目录、截图与驱动日志并通过 t.diagnostic 输出路径。
 * `homeFallback` 模拟未设置 XDG_CONFIG_HOME：把 HOME 指向临时目录，验证 `~/.config` 回落。
 * `path` 追加到应用进程的 `PATH` 前面（用于放置假的 `xdg-open` 等外部程序）；
 * `env` 额外注入应用进程的环境变量。两者都会随驱动进程传给被测应用。
 * `prepare` 在驱动启动前收到临时 XDG_CONFIG_HOME，用于预置 `user-dirs.dirs` 等文件。
 */
export const withApp = async (
  t,
  body,
  { x11 = false, homeFallback = false, binary = binaryPath, path, env: extraEnv = {}, prepare } = {}
) => {
  const configHome = createTempConfigHome()
  const env = homeFallback
    ? { ...(x11 ? (x11Env() ?? process.env) : process.env), HOME: configHome }
    : appEnv(configHome, { x11 })
  if (homeFallback) {
    delete env.XDG_CONFIG_HOME
  }
  if (path) {
    env.PATH = env.PATH ? `${path}:${env.PATH}` : path
  }
  Object.assign(env, extraEnv)
  const dataDir = homeFallback
    ? join(configHome, '.config', dataDirectoryName)
    : dataDirectory(configHome)
  if (prepare) {
    await prepare(configHome)
  }
  const driverProcess = await startTauriDriver({ env })
  const driver = new WebDriver(driverProcess.port)
  let succeeded = false
  try {
    await startSession(driver, { binary })
    await body(driver, {
      configHome,
      dataDir,
      env,
      binaryPath,
      restart: async () => {
        await driver.deleteSession()
        await startSession(driver, { binary })
      },
    })
    succeeded = true
  } finally {
    if (!succeeded && driver.sessionId) {
      try {
        const screenshot = await driver.screenshot()
        writeFileSync(join(configHome, 'failure-screenshot.png'), Buffer.from(screenshot, 'base64'))
      } catch {
        // 截图只是辅助信息
      }
    }
    await driver.deleteSession()
    await stopTauriDriver(driverProcess)
    if (succeeded) {
      rmSync(configHome, { recursive: true, force: true })
    } else {
      t.diagnostic(`preserved GUI test config home: ${configHome}`)
      t.diagnostic(`tauri-driver output:\n${driverProcess.output()}`)
    }
  }
}
