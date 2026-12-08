import assert from 'node:assert/strict'
import test from 'node:test'
import {
  findX11WindowByTitle,
  guiSkipReason,
  hasWindowManager,
  realConfigHome,
  snapshotDirectory,
  x11Env,
} from './lib/env.mjs'
import { dismissStartupDialog, openSettings, selectors, withApp } from './lib/app.mjs'

const skip = guiSkipReason()

test('GUI: window title', { skip: skip ?? false }, async (t) => {
  const x11 = x11Env()
  if (!x11) {
    t.skip('window title needs X11/xprop')
    return
  }
  if (!hasWindowManager(x11)) {
    t.skip('window title needs a window manager (X11 _NET_CLIENT_LIST)')
    return
  }
  // Xwayland 分数缩放下 WebDriver 原生点击坐标错位，标题用例改用脚本点击。
  await withApp(
    t,
    async (driver) => {
      await dismissStartupDialog(driver, { pointer: false })
      const windowId = await driver.waitUntil(
        () => findX11WindowByTitle(x11, 'DeepSeek Chat Demo'),
        { timeout: 5000, description: 'X11 window titled DeepSeek Chat Demo' }
      )
      t.diagnostic(`window title verified via xprop for ${windowId}`)
    },
    { x11: true }
  )
})

test('GUI: chat UI and settings dialog', { skip: skip ?? false }, async (t) => {
  await withApp(t, async (driver) => {
    await dismissStartupDialog(driver)

    assert.equal(
      await driver.executeScript(`return !!document.querySelector('textarea')`),
      true,
      'chat input should be rendered'
    )
    const sendLabel = await driver.executeScript(
      `return document.querySelector('button[aria-label="Send"], button[aria-label="发送"]')?.getAttribute('aria-label')`
    )
    assert.ok(sendLabel === 'Send' || sendLabel === '发送', `send button missing: ${sendLabel}`)

    await openSettings(driver)
    assert.equal(
      (await driver.findElementsCss(selectors.dialog)).length,
      1,
      'settings dialog should open'
    )
    assert.ok(
      await driver.findCss(`${selectors.dialog} [role="radiogroup"]`),
      'settings dialog should show the general section'
    )
    await driver.click(await driver.findCss(selectors.dialogClose))
    await driver.waitUntil(
      async () => (await driver.findElementsCss(selectors.dialog)).length === 0,
      { description: 'settings dialog closed' }
    )
  })
})

test(
  'GUI: data stays in XDG_CONFIG_HOME and settings survive restart',
  { skip: skip ?? false },
  async (t) => {
    await withApp(t, async (driver, { configHome, dataDir, restart }) => {
      const realBefore = snapshotDirectory(realConfigHome)
      await dismissStartupDialog(driver)
      await openSettings(driver)

      await driver.clickXpath(selectors.themeDark)
      await driver.waitUntil(
        async () =>
          (await driver.executeScript(
            `return localStorage.getItem('chat-demo:theme-preference')`
          )) === 'dark',
        { description: 'theme preference persisted to localStorage' }
      )

      // 默认界面语言由 navigator.language 决定；显式切换到简体中文，重启后才能证明是持久化而非默认值。
      await driver.clickXpath(selectors.languageTrigger)
      await driver.clickXpath(selectors.languageZhOption)
      await driver.waitUntil(
        async () =>
          (await driver.executeScript(`return document.documentElement.lang`)) === 'zh-CN',
        { description: 'locale switched to zh-CN' }
      )

      await driver.click(await driver.findCss(selectors.dialogClose))
      const stored = await driver.executeScript(
        `return {
          locale: localStorage.getItem('chat-demo:locale'),
          theme: localStorage.getItem('chat-demo:theme-preference'),
        }`
      )
      assert.deepEqual(stored, { locale: 'zh-CN', theme: 'dark' })

      await driver.waitUntil(
        () => snapshotDirectory(dataDir).some((entry) => entry.startsWith('localstorage/')),
        { description: 'localStorage files under the pinned data directory' }
      )
      const dataFiles = snapshotDirectory(dataDir)
      assert.ok(
        dataFiles.some((entry) => entry.startsWith('localstorage/')),
        `expected localStorage files, got:\n${dataFiles.join('\n')}`
      )
      assert.ok(
        dataDir.startsWith(configHome),
        `data directory ${dataDir} should be inside ${configHome}`
      )
      assert.deepEqual(
        snapshotDirectory(realConfigHome),
        realBefore,
        `real user config directory ${realConfigHome} must not change`
      )

      await restart()
      await dismissStartupDialog(driver)

      assert.equal(
        await driver.executeScript(`return document.documentElement.lang`),
        'zh-CN',
        'locale should survive restart'
      )
      assert.equal(
        await driver.executeScript(`return document.body.classList.contains('dark')`),
        true,
        'dark theme should survive restart'
      )
      assert.equal(
        await driver.executeScript(`return localStorage.getItem('chat-demo:theme-preference')`),
        'dark'
      )
      await openSettings(driver)
      assert.ok(
        await driver.findXpath(selectors.themeDarkSelected),
        'settings dialog should show dark theme selected after restart'
      )
    })
  }
)

test(
  'GUI: falls back to HOME/.config when XDG_CONFIG_HOME is unset',
  { skip: skip ?? false },
  async (t) => {
    await withApp(
      t,
      async (driver, { dataDir }) => {
        const realBefore = snapshotDirectory(realConfigHome)
        await dismissStartupDialog(driver)
        await openSettings(driver)
        await driver.clickXpath(selectors.themeDark)
        await driver.waitUntil(
          () => snapshotDirectory(dataDir).some((entry) => entry.startsWith('localstorage/')),
          { description: 'localStorage files under the HOME fallback data directory' }
        )
        assert.ok(
          dataDir.endsWith('/.config/local.deepseek-chatdemo'),
          `data directory should fall back under HOME: ${dataDir}`
        )
        assert.deepEqual(
          snapshotDirectory(realConfigHome),
          realBefore,
          `real user config directory ${realConfigHome} must not change`
        )
      },
      { homeFallback: true }
    )
  }
)

test('GUI: unsent draft text survives restart', { skip: skip ?? false }, async (t) => {
  await withApp(t, async (driver, { restart }) => {
    await dismissStartupDialog(driver)
    const textarea = await driver.findCss(selectors.chatInput)
    await driver.click(textarea)
    const draft = '草稿 draft that must survive a restart'
    await driver.sendKeys(textarea, draft)
    await driver.waitUntil(
      async () =>
        (await driver.executeScript(`return localStorage.getItem('chat-demo:drafts')`))?.includes(
          draft
        ),
      { description: 'draft text persisted to localStorage' }
    )

    await restart()
    await dismissStartupDialog(driver)
    await driver.waitUntil(
      async () =>
        (await driver.executeScript(`return document.querySelector('textarea')?.value`)) === draft,
      { description: 'draft text restored in the chat input' }
    )
    assert.equal(
      await driver.executeScript(`return document.querySelector('textarea')?.value`),
      draft
    )
  })
})
