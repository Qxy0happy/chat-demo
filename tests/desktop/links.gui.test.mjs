import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { dismissStartupDialog, withApp } from './lib/app.mjs'
import { guiSkipReason } from './lib/env.mjs'

const skip = guiSkipReason()

/**
 * 在临时目录里放一个假的 `xdg-open`：只把收到的参数追加到日志文件，
 * 这样既不会真的拉起浏览器，也能断言桌面壳确实把外链交给了系统。
 */
const createFakeOpener = () => {
  const root = mkdtempSync(join(tmpdir(), 'chat-demo-opener-'))
  const bin = join(root, 'bin')
  mkdirSync(bin)
  const log = join(root, 'xdg-open.log')
  const script = join(bin, 'xdg-open')
  writeFileSync(script, `#!/bin/sh\nprintf '%s\\n' "$*" >> "${log}"\nexit 0\n`)
  chmodSync(script, 0o755)
  return {
    bin,
    log,
    lines: () => (existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : []),
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  }
}

const appOrigin = (driver) => driver.executeScript('return location.origin')

const isAppResponsive = async (driver) =>
  (await driver.executeScript(`return !!document.querySelector('textarea')`)) === true

test(
  'GUI: http(s) new-window requests are handed to the system browser',
  { skip: skip ?? false },
  async (t) => {
    const opener = createFakeOpener()
    try {
      await withApp(
        t,
        async (driver) => {
          await dismissStartupDialog(driver, { pointer: false })
          const handlesBefore = await driver.getWindowHandles()

          // `window.open` 需要用户手势，脚本调用会被 WebKitGTK 的弹窗拦截；
          // 用真实点击触发页面里的 `target="_blank"` 链接，与 CitationLink 的路径一致。
          await driver.executeScript(`
            const link = document.createElement('a')
            link.id = 'external-link-probe'
            link.href = 'https://example.com/from-desktop-shell'
            link.target = '_blank'
            link.rel = 'noopener noreferrer'
            link.textContent = 'external link'
            link.style.cssText = 'position:fixed;top:0;left:0;z-index:9999;padding:8px;background:#fff'
            document.body.appendChild(link)
          `)
          await driver.click(await driver.findCss('#external-link-probe'))
          await driver.waitUntil(
            () =>
              opener
                .lines()
                .some((line) => line.includes('https://example.com/from-desktop-shell')),
            { timeout: 8000, description: 'xdg-open invoked with the external URL' }
          )

          // 关闭新窗口是异步的；留出时间观察 WebDriver 是否多出窗口句柄。
          await sleep(500)
          assert.deepEqual(
            await driver.getWindowHandles(),
            handlesBefore,
            'external links must not create a WebView window'
          )
          assert.equal(await appOrigin(driver), 'tauri://localhost')
          assert.ok(await isAppResponsive(driver), 'app should stay responsive')
        },
        { path: opener.bin }
      )
    } finally {
      opener.cleanup()
    }
  }
)

test('GUI: non-http(s) new-window requests are refused', { skip: skip ?? false }, async (t) => {
  const opener = createFakeOpener()
  try {
    await withApp(
      t,
      async (driver) => {
        await dismissStartupDialog(driver, { pointer: false })
        const handlesBefore = await driver.getWindowHandles()
        const urlBefore = await driver.getCurrentUrl()

        // 与 http(s) 用例一样用真实点击，避免脚本调用被弹窗拦截后产生“假通过”。
        for (const [id, href] of [
          ['mailto-probe', 'mailto:desktop-shell@example.com'],
          ['file-probe', 'file:///etc/hostname'],
        ]) {
          await driver.executeScript(
            `
              const link = document.createElement('a')
              link.id = arguments[0]
              link.href = arguments[1]
              link.target = '_blank'
              link.textContent = 'refused scheme'
              link.style.cssText =
                'position:fixed;top:0;left:0;z-index:9999;padding:8px;background:#fff'
              document.body.appendChild(link)
            `,
            [id, href]
          )
          await driver.click(await driver.findCss(`#${id}`))
          await sleep(400)
        }
        await sleep(700)

        assert.deepEqual(opener.lines(), [], 'no external program should be invoked')
        assert.deepEqual(
          await driver.getWindowHandles(),
          handlesBefore,
          'refused schemes must not create a WebView window'
        )
        assert.equal(await driver.getCurrentUrl(), urlBefore, 'page must not navigate')
        assert.equal(await appOrigin(driver), 'tauri://localhost')
        assert.ok(await isAppResponsive(driver), 'app should stay responsive')
      },
      { path: opener.bin }
    )
  } finally {
    opener.cleanup()
  }
})

test(
  'GUI: main window cannot navigate away from the app origin',
  { skip: skip ?? false },
  async (t) => {
    const opener = createFakeOpener()
    try {
      await withApp(
        t,
        async (driver) => {
          await dismissStartupDialog(driver, { pointer: false })

          await driver.executeScript(`location.href = 'https://example.com/navigation-attempt'`)
          await sleep(1200)

          assert.equal(await appOrigin(driver), 'tauri://localhost')
          assert.ok(await isAppResponsive(driver), 'app must stay on the application page')
          assert.deepEqual(opener.lines(), [], 'blocked navigation must not open a browser')
        },
        { path: opener.bin }
      )
    } finally {
      opener.cleanup()
    }
  }
)

test(
  'GUI: a second launch exits while the first instance keeps running',
  { skip: skip ?? false },
  async (t) => {
    await withApp(t, async (driver, { env, binaryPath }) => {
      await dismissStartupDialog(driver, { pointer: false })

      const startedAt = Date.now()
      const second = spawn(binaryPath, [], { env, stdio: 'ignore' })
      const exited = await Promise.race([
        once(second, 'exit').then(([code, signal]) => ({ code, signal })),
        sleep(10_000).then(() => null),
      ])
      if (!exited) {
        second.kill('SIGKILL')
      }
      const elapsed = Date.now() - startedAt
      assert.ok(exited, `second instance did not exit within 10s (elapsed ${elapsed}ms)`)
      t.diagnostic(
        `second instance exited after ${elapsed}ms (code=${exited.code}, signal=${exited.signal})`
      )

      assert.equal(await appOrigin(driver), 'tauri://localhost')
      assert.ok(await isAppResponsive(driver), 'first instance should keep running')
    })
  }
)

test(
  'GUI: microphone requests are handled without breaking the app',
  { skip: skip ?? false },
  async (t) => {
    await withApp(t, async (driver) => {
      await dismissStartupDialog(driver, { pointer: false })

      const available = await driver.executeScript(
        `return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)`
      )
      if (!available) {
        t.skip('media devices unavailable')
        return
      }

      const result = await driver.executeScript(`
        try {
          return Promise.race([
            navigator.mediaDevices.getUserMedia({ audio: true }).then(
              (stream) => {
                for (const track of stream.getTracks()) track.stop()
                return { ok: true, error: null }
              },
              (error) => ({ ok: false, error: String(error) })
            ),
            new Promise((resolve) =>
              setTimeout(() => resolve({ ok: false, error: 'timeout' }), 8000)
            ),
          ])
        } catch (error) {
          return { ok: false, error: String(error) }
        }
      `)
      t.diagnostic(`getUserMedia result: ${JSON.stringify(result)}`)

      assert.equal(
        result?.ok,
        true,
        `getUserMedia must grant a microphone stream: ${result?.error}`
      )
      assert.equal(await appOrigin(driver), 'tauri://localhost')
      assert.ok(await isAppResponsive(driver), 'app must not crash or show a blank window')
    })
  }
)

test(
  'GUI: same-origin blob preview opens without breaking the app',
  { skip: skip ?? false },
  async (t) => {
    await withApp(t, async (driver) => {
      await dismissStartupDialog(driver, { pointer: false })
      const mainHandle = await driver.getWindowHandle()

      const blobUrl = await driver.executeScript(`
        return URL.createObjectURL(
          new Blob(['<p id="blob-preview">blob preview</p>'], { type: 'text/html' })
        )
      `)
      await driver.executeScript(
        `
        const link = document.createElement('a')
        link.id = 'blob-preview-probe'
        link.href = arguments[0]
        link.target = '_blank'
        link.textContent = 'blob preview'
        link.style.cssText = 'position:fixed;top:0;left:0;z-index:9999;padding:8px;background:#fff'
        document.body.appendChild(link)
      `,
        [blobUrl]
      )
      await driver.click(await driver.findCss('#blob-preview-probe'))
      const handles = await driver.waitUntil(
        async () => {
          const current = await driver.getWindowHandles()
          return current.length > 1 ? current : null
        },
        { timeout: 10_000, description: 'blob preview window handle' }
      )
      const preview = handles.find((handle) => handle !== mainHandle)
      await driver.switchToWindow(preview)
      const text = await driver.executeScript(
        'return document.body ? document.body.textContent : ""'
      )
      assert.equal(text.trim(), 'blob preview', 'preview window should render the blob HTML')
      await driver.closeWindow()

      await driver.switchToWindow(mainHandle)
      assert.equal(await appOrigin(driver), 'tauri://localhost')
      assert.ok(await isAppResponsive(driver), 'app must stay responsive after the preview')
    })
  }
)
