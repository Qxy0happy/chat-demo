import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { dismissStartupDialog, openSettings, selectors, withApp } from './lib/app.mjs'
import { guiSkipReason } from './lib/env.mjs'

const artifact = process.env.DEEPSEEK_PKG ? resolve(process.env.DEEPSEEK_PKG) : null
const skip =
  guiSkipReason() ?? (artifact ? false : 'DEEPSEEK_PKG is not set (path to the built .pkg.tar.zst)')

/**
 * 用 `pnpm test:package` 产出的 pacman 归档验证真实安装形态：
 * 解包到临时根目录后启动包内二进制，确认发布构建的固定源、聊天界面与设置弹窗。
 */
test('GUI: packaged binary launches from the built pacman archive', { skip }, async (t) => {
  assert.ok(artifact, 'DEEPSEEK_PKG is required for this test')
  assert.ok(existsSync(artifact), `DEEPSEEK_PKG does not exist: ${artifact}`)

  const root = mkdtempSync(join(tmpdir(), 'chat-demo-pkg-launch-'))
  try {
    execFileSync('bsdtar', ['-xf', artifact, '-C', root], { stdio: 'inherit' })
    const binary = join(root, 'usr/bin/deepseek-chat-demo')
    assert.ok(existsSync(binary), `package does not contain ${binary}`)

    await withApp(
      t,
      async (driver) => {
        await dismissStartupDialog(driver, { pointer: false })

        assert.equal(
          await driver.executeScript('return location.origin'),
          'tauri://localhost',
          'packaged app must load from the fixed origin'
        )
        assert.equal(
          await driver.executeScript('return !!document.querySelector("textarea")'),
          true,
          'packaged app should render the chat input'
        )

        await openSettings(driver, { pointer: false })
        assert.equal(
          (await driver.findElementsCss(selectors.dialog)).length,
          1,
          'packaged app should open the settings dialog'
        )
      },
      { binary }
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
