import { expect, test } from '@playwright/test'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { startMockApi } from './lib/mock-api.mjs'

const repoRoot = resolve(import.meta.dirname, '../..')
const serverBinary = join(repoRoot, 'desktop/bin/deepseek-chat-demo-server')
const serverUrl = 'http://localhost:8091'
const assistantContent = '.ds-assistant-message-main-content'
const stopButton = /停止生成|Stop/

const PROMPT = 'Hello desktop'
const SLOW_PROMPT = '[slow] keep streaming until stopped'
const expectedReply = `Mock streamed reply for: ${PROMPT}`

let mock
let server
let tempRoot

const stopProcess = async (child) => {
  if (!child || child.exitCode !== null) {
    return
  }
  child.kill('SIGTERM')
  await Promise.race([once(child, 'exit'), new Promise((resolve) => setTimeout(resolve, 3000))])
  if (child.exitCode === null) {
    child.kill('SIGKILL')
  }
}

const waitForServer = async () => {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      const response = await fetch(`${serverUrl}/`)
      if (response.ok) {
        return
      }
    } catch {
      // The server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error(`server did not answer on ${serverUrl}`)
}

test.beforeAll(async () => {
  expect(existsSync(serverBinary), `missing ${serverBinary}; run pnpm build:gui:server`).toBe(true)
  mock = await startMockApi({ chunkDelayMs: 250 })
  tempRoot = mkdtempSync(join(tmpdir(), 'deepseek-wails-chat-'))
  server = spawn(serverBinary, [], {
    cwd: repoRoot,
    env: {
      ...process.env,
      HOME: join(tempRoot, 'home'),
      XDG_DATA_HOME: join(tempRoot, 'data'),
      XDG_CACHE_HOME: join(tempRoot, 'cache'),
      XDG_CONFIG_HOME: join(tempRoot, 'config'),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const output = []
  server.stdout.on('data', (chunk) => output.push(chunk.toString()))
  server.stderr.on('data', (chunk) => output.push(chunk.toString()))
  server.on('exit', (code) => {
    if (code !== 0 && code !== null) {
      process.stderr.write(`server exited with ${code}\n${output.join('')}`)
    }
  })
  await waitForServer()
})

test.afterAll(async () => {
  await stopProcess(server)
  await mock?.close()
  if (tempRoot) {
    rmSync(tempRoot, { recursive: true, force: true })
  }
})

test('chat streams, stops on demand and survives reload', async ({ page }) => {
  await page.goto(`${serverUrl}/`)

  const dialog = page.locator('[role="dialog"]')
  await expect(dialog).toBeVisible({ timeout: 15_000 })
  const password = dialog.locator('input[type="password"]')
  await password.fill('mock-api-key')
  await dialog.getByRole('button', { name: /^(Confirm|确认)$/ }).click()
  await expect(password).toHaveCount(0, { timeout: 10_000 })
  await dialog.locator('button[aria-label="Close"], button[aria-label="关闭"]').click()
  await expect(dialog).toHaveCount(0)

  expect(await page.evaluate(() => localStorage.getItem('chat-demo:api-key'))).toBe('mock-api-key')

  const input = page.locator('textarea')
  await input.fill(PROMPT)
  await input.press('Enter')
  await expect(page.locator('body')).toContainText(PROMPT, { timeout: 10_000 })

  const stop = page.getByRole('button', { name: stopButton })
  await expect(stop).toBeVisible({ timeout: 10_000 })
  const content = page.locator(assistantContent)
  await expect
    .poll(async () => (await content.last().textContent())?.length ?? 0)
    .toBeGreaterThan(0)
  const firstLength = (await content.last().textContent())?.length ?? 0
  await expect
    .poll(async () => (await content.last().textContent())?.length ?? 0)
    .toBeGreaterThan(firstLength)
  await expect(content.last()).toContainText(expectedReply, { timeout: 20_000 })
  await expect(stop).toHaveCount(0, { timeout: 10_000 })

  await input.fill(SLOW_PROMPT)
  await input.press('Enter')
  await expect(stop).toBeVisible({ timeout: 10_000 })
  await expect
    .poll(async () => (await content.last().textContent())?.length ?? 0)
    .toBeGreaterThan(0)
  await stop.click()
  await expect(stop).toHaveCount(0, { timeout: 10_000 })
  const stoppedText = (await content.last().textContent()) ?? ''
  await page.waitForTimeout(1500)
  expect((await content.last().textContent()) ?? '').toBe(stoppedText)

  await page.reload()
  await expect(page.locator('textarea')).toBeVisible()
  const title = `Mock chat: ${PROMPT.slice(0, 24)}`
  await expect(page.getByText(title, { exact: true }).first()).toBeVisible({ timeout: 15_000 })
  await page.getByText(title, { exact: true }).first().click()
  await expect(page.locator('body')).toContainText(PROMPT)
  await expect(page.locator('body')).toContainText(expectedReply)

  expect(mock.requests.some((item) => item.method === 'OPTIONS' && item.path === '/models')).toBe(
    true
  )
  expect(mock.requests.some((item) => item.method === 'GET' && item.path === '/models')).toBe(true)
  expect(
    mock.requests.filter((item) => item.method === 'POST' && item.path === '/anthropic/v1/messages')
      .length
  ).toBeGreaterThanOrEqual(2)
  expect(mock.requests.every((item) => item.origin === null || item.origin === serverUrl)).toBe(
    true
  )
})
