import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { setTimeout as sleep } from 'node:timers/promises'
import { tauriDriverPath, webkitDriverPath } from './env.mjs'

const ELEMENT_KEY = 'element-6066-11e4-a52e-4f735466cecf'

const freePort = () =>
  new Promise((resolve, reject) => {
    const server = createServer()
    server.unref()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })

/**
 * 启动 `tauri-driver`（内部再启动系统 WebKitWebDriver）。
 * 进程组独立，停止时整组回收，避免留下 WebKitWebDriver 或应用窗口。
 */
export const startTauriDriver = async ({ env }) => {
  const port = await freePort()
  // 原生驱动端口也显式分配：默认 4445 会与并行工作区或残留驱动冲突。
  const nativePort = await freePort()
  const child = spawn(
    tauriDriverPath,
    [
      '--port',
      String(port),
      '--native-port',
      String(nativePort),
      '--native-driver',
      webkitDriverPath,
    ],
    { env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] }
  )
  let output = ''
  child.stdout.on('data', (chunk) => {
    output += chunk
  })
  child.stderr.on('data', (chunk) => {
    output += chunk
  })
  const deadline = Date.now() + 15_000
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`tauri-driver exited with ${child.exitCode}: ${output}`)
    }
    try {
      const response = await fetch(`http://127.0.0.1:${port}/status`, {
        signal: AbortSignal.timeout(1000),
      })
      if (response.ok) {
        return { port, child, output: () => output }
      }
    } catch {
      // 尚未监听
    }
    await sleep(100)
  }
  await stopTauriDriver({ child })
  throw new Error(`tauri-driver did not become ready on port ${port}: ${output}`)
}

export const stopTauriDriver = async ({ child }) => {
  if (child.exitCode !== null) {
    return
  }
  try {
    process.kill(-child.pid, 'SIGTERM')
  } catch {
    child.kill('SIGTERM')
  }
  const exited = await Promise.race([
    once(child, 'exit').then(() => true),
    sleep(3000).then(() => false),
  ])
  if (!exited) {
    try {
      process.kill(-child.pid, 'SIGKILL')
    } catch {
      child.kill('SIGKILL')
    }
  }
}

/** 极简 W3C WebDriver 客户端：只封装本项目 GUI 测试需要的命令。 */
export class WebDriver {
  constructor(port) {
    this.base = `http://127.0.0.1:${port}`
    this.sessionId = null
  }

  async request(method, path, body, timeout = 30_000) {
    const response = await fetch(this.base + path, {
      method,
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    })
    const text = await response.text()
    let payload = {}
    try {
      payload = text ? JSON.parse(text) : {}
    } catch {
      throw new Error(`${method} ${path} returned non-JSON: ${text.slice(0, 500)}`)
    }
    if (!response.ok || payload.value?.error) {
      throw new Error(`${method} ${path} failed (${response.status}): ${text.slice(0, 500)}`)
    }
    return payload.value
  }

  /** 创建会话；应用由 WebKitWebDriver 按绝对路径启动。 */
  async createSession(application) {
    const value = await this.request(
      'POST',
      '/session',
      {
        capabilities: {
          alwaysMatch: {
            browserName: 'wry',
            'tauri:options': { application },
          },
        },
      },
      60_000
    )
    this.sessionId = value.sessionId
    await this.request('POST', `/session/${this.sessionId}/timeouts`, {
      implicit: 0,
      pageLoad: 30_000,
      script: 30_000,
    })
    return value
  }

  async deleteSession() {
    if (!this.sessionId) {
      return
    }
    const sessionId = this.sessionId
    this.sessionId = null
    try {
      await this.request('DELETE', `/session/${sessionId}`)
    } catch {
      // 应用已退出或会话已被驱动回收
    }
  }

  /** 在当前页面执行同步脚本，脚本必须使用 return 返回结果。 */
  async executeScript(script, args = []) {
    return this.request('POST', `/session/${this.sessionId}/execute/sync`, { script, args })
  }

  async getTitle() {
    return this.request('GET', `/session/${this.sessionId}/title`)
  }

  async getCurrentUrl() {
    return this.request('GET', `/session/${this.sessionId}/url`)
  }

  /** 当前会话的全部窗口句柄；顺序由驱动决定。 */
  async getWindowHandles() {
    return this.request('GET', `/session/${this.sessionId}/window/handles`)
  }

  async getWindowHandle() {
    return this.request('GET', `/session/${this.sessionId}/window`)
  }

  async switchToWindow(handle) {
    await this.request('POST', `/session/${this.sessionId}/window`, { handle })
  }

  /** 关闭当前窗口；当前句柄失效时由调用方切回原窗口。 */
  async closeWindow() {
    return this.request('DELETE', `/session/${this.sessionId}/window`)
  }

  async setWindowRect(rect) {
    return this.request('POST', `/session/${this.sessionId}/window/rect`, rect)
  }

  async screenshot() {
    return this.request('GET', `/session/${this.sessionId}/screenshot`)
  }

  elementId(element) {
    const id = element?.[ELEMENT_KEY]
    if (!id) {
      throw new Error(`not a WebDriver element: ${JSON.stringify(element)}`)
    }
    return id
  }

  async findElement(using, value) {
    return this.request('POST', `/session/${this.sessionId}/element`, { using, value })
  }

  async findElements(using, value) {
    return this.request('POST', `/session/${this.sessionId}/elements`, { using, value })
  }

  async findCss(selector) {
    return this.findElement('css selector', selector)
  }

  async findElementsCss(selector) {
    return this.findElements('css selector', selector)
  }

  async findXpath(xpath) {
    return this.findElement('xpath', xpath)
  }

  async click(element) {
    await this.request(
      'POST',
      `/session/${this.sessionId}/element/${this.elementId(element)}/click`,
      {}
    )
  }

  async clickCss(selector) {
    await this.click(await this.findCss(selector))
  }

  async clickXpath(xpath) {
    await this.click(await this.findXpath(xpath))
  }

  /**
   * 在当前页面用 DOM `click()` 触发真实控件（React 处理器照常执行）。
   * Xwayland 分数缩放下 WebDriver 原生点击坐标会错位，窗口标题用例改用此方式。
   */
  async clickScript(using, value) {
    const css = using === 'css selector' ? value : null
    return this.executeScript(
      `const target = arguments[0]
        ? document.querySelector(arguments[0])
        : document.evaluate(
            arguments[1],
            document,
            null,
            XPathResult.FIRST_ORDERED_NODE_TYPE,
            null
          ).singleNodeValue
      if (!target) return false
      target.click()
      return true`,
      [css, value]
    )
  }

  /** 清空输入框并按顺序输入文本（支持中文与换行）。 */
  async sendKeys(element, text) {
    await this.request(
      'POST',
      `/session/${this.sessionId}/element/${this.elementId(element)}/value`,
      { text, value: [...text] }
    )
  }

  /** 轮询直到 `check` 返回真值；超时抛出带描述的异常。 */
  async waitUntil(check, { timeout = 10_000, interval = 100, description = 'condition' } = {}) {
    const deadline = Date.now() + timeout
    let lastError
    while (Date.now() < deadline) {
      try {
        const result = await check()
        if (result) {
          return result
        }
      } catch (error) {
        lastError = error
      }
      await sleep(interval)
    }
    throw new Error(
      `timed out after ${timeout}ms waiting for ${description}` +
        (lastError ? `: ${lastError.message}` : '')
    )
  }
}
