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

const configureApiKey = async (page) => {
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
}

const messageRequests = () =>
  mock.requests.filter((item) => item.method === 'POST' && item.path === '/anthropic/v1/messages')

const requestForPrompt = (prompt) =>
  messageRequests().find((item) => JSON.stringify(item.body ?? {}).includes(prompt))

const thinkingTrigger = (page) => page.getByRole('button', { name: /深度思考|DeepThink/ })
const thinkingMenu = (page) => page.getByRole('dialog', { name: /深度思考设置|DeepThink settings/ })
const effortSlider = (page) =>
  thinkingMenu(page).getByRole('slider', { name: /思考强度|Thinking effort/ })

const sendPrompt = async (page, prompt) => {
  const input = page.locator('textarea')
  await input.click()
  await input.fill(prompt)
  await input.press('Enter')
  await expect(page.locator(assistantContent).last()).toContainText(
    `Mock streamed reply for: ${prompt}`,
    { timeout: 20_000 }
  )
}

const selectAssistantText = async (page, length = 12) => {
  await page
    .locator(assistantContent)
    .last()
    .evaluate((element, length) => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
      let node = walker.nextNode()
      while (node && !node.textContent?.trim()) {
        node = walker.nextNode()
      }
      if (!node) {
        throw new Error('assistant content has no text')
      }
      const range = document.createRange()
      range.setStart(node, 0)
      range.setEnd(node, Math.min(length, node.textContent.length))
      const selection = window.getSelection()
      selection.removeAllRanges()
      selection.addRange(range)
      document.dispatchEvent(new Event('selectionchange'))
    }, length)
}

const selectionButton = (page) => page.getByRole('button', { name: /选中追问|Ask about selection/ })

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
  await configureApiKey(page)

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

test('DeepThink menu sends the selected effort', async ({ page }) => {
  await configureApiKey(page)
  const prompt = 'thinking effort low'
  await thinkingTrigger(page).click()
  const menu = thinkingMenu(page)
  await expect(menu).toBeVisible()

  const toggle = menu.getByRole('switch', { name: /深度思考|DeepThink/ })
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'true')

  await effortSlider(page).focus()
  await page.keyboard.press('Home')
  await expect(effortSlider(page)).toHaveValue('0')

  const input = page.locator('textarea')
  await input.click()
  await expect(thinkingMenu(page)).toHaveCount(0)
  await expect(thinkingTrigger(page)).toBeFocused()
  await input.fill(prompt)
  await input.press('Enter')

  await expect.poll(() => requestForPrompt(prompt)?.body?.output_config?.effort).toBe('low')
  expect(requestForPrompt(prompt)?.body?.thinking).toEqual({ type: 'enabled' })
})

test('DeepThink off omits effort from the request', async ({ page }) => {
  await configureApiKey(page)
  const prompt = 'thinking effort off'
  const input = page.locator('textarea')
  await input.fill(prompt)
  await input.press('Enter')

  await expect.poll(() => requestForPrompt(prompt)?.body?.thinking).toEqual({ type: 'disabled' })
  expect(requestForPrompt(prompt)?.body).not.toHaveProperty('output_config')
})

test('thinking effort persists across reload', async ({ page }) => {
  await configureApiKey(page)
  const trigger = thinkingTrigger(page)
  await trigger.click()
  let menu = thinkingMenu(page)
  const toggle = menu.getByRole('switch', { name: /深度思考|DeepThink/ })
  if ((await toggle.getAttribute('aria-checked')) !== 'true') {
    await toggle.click()
  }
  await effortSlider(page).focus()
  await page.keyboard.press('End')
  await expect(effortSlider(page)).toHaveValue('2')
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(trigger).toBeFocused()
  expect(await page.evaluate(() => localStorage.getItem('chat-demo:thinking-effort'))).toBe('max')

  await page.reload()
  await expect(page.locator('textarea')).toBeVisible()
  await thinkingTrigger(page).click()
  menu = thinkingMenu(page)
  await expect(effortSlider(page)).toHaveValue('2')
})

test('DeepThink menu exposes switch state and disables effort when off', async ({ page }) => {
  await configureApiKey(page)
  const trigger = thinkingTrigger(page)
  await trigger.click()
  const menu = thinkingMenu(page)
  const toggle = menu.getByRole('switch', { name: /深度思考|DeepThink/ })
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
  await expect(effortSlider(page)).toBeDisabled()
  await expect(menu).toContainText(/开启深度思考后生效|Available when DeepThink is on/)

  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(trigger).toBeFocused()
})

test('regenerate uses the current thinking effort', async ({ page }) => {
  await configureApiKey(page)
  const prompt = 'regenerate effort'
  await thinkingTrigger(page).click()
  const menu = thinkingMenu(page)
  const toggle = menu.getByRole('switch', { name: /深度思考|DeepThink/ })
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await effortSlider(page).focus()
  await page.keyboard.press('Home')
  await sendPrompt(page, prompt)
  expect(requestForPrompt(prompt)?.body?.output_config?.effort).toBe('low')

  await thinkingTrigger(page).click()
  await effortSlider(page).focus()
  await page.keyboard.press('End')
  await expect(effortSlider(page)).toHaveValue('2')
  await page.keyboard.press('Escape')

  const before = messageRequests().length
  await page
    .getByRole('button', { name: /重新生成|Regenerate/ })
    .last()
    .click()
  await expect.poll(() => messageRequests().length).toBeGreaterThan(before)
  expect(messageRequests().at(-1)?.body?.output_config?.effort).toBe('max')
})

test('selection quote inserts at the composer cursor and preserves the draft', async ({ page }) => {
  await configureApiKey(page)
  await sendPrompt(page, 'selection quote source')
  const input = page.locator('textarea')
  await input.fill('prefix suffix')
  await input.evaluate((element) => {
    element.focus()
    element.setSelectionRange(7, 7)
  })

  await selectAssistantText(page, 12)
  const button = selectionButton(page)
  await expect(button).toBeVisible()
  await button.click()

  const value = await input.inputValue()
  expect(value.startsWith('prefix > ')).toBe(true)
  expect(value.endsWith('\n\nsuffix')).toBe(true)
  expect(value).toContain('Mock')
  await expect(input).toBeFocused()
  const caret = await input.evaluate((element) => element.selectionStart)
  expect(caret).toBe(value.length - 'suffix'.length)
})

test('selection toolbar ignores user, collapsed and cross-message selections', async ({ page }) => {
  await configureApiKey(page)
  const first = 'selection negative first'
  const second = 'selection negative second'
  await sendPrompt(page, first)
  await sendPrompt(page, second)
  const button = selectionButton(page)

  await page
    .getByText(first, { exact: true })
    .first()
    .evaluate((element) => {
      const range = document.createRange()
      range.selectNodeContents(element)
      const selection = window.getSelection()
      selection.removeAllRanges()
      selection.addRange(range)
      document.dispatchEvent(new Event('selectionchange'))
    })
  await page.waitForTimeout(300)
  await expect(button).toHaveCount(0)

  await page
    .locator(assistantContent)
    .last()
    .evaluate((element) => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
      const node = walker.nextNode()
      const range = document.createRange()
      range.setStart(node, 0)
      range.collapse(true)
      const selection = window.getSelection()
      selection.removeAllRanges()
      selection.addRange(range)
      document.dispatchEvent(new Event('selectionchange'))
    })
  await page.waitForTimeout(300)
  await expect(button).toHaveCount(0)

  await page.evaluate(() => {
    const contents = [...document.querySelectorAll('.ds-assistant-message-main-content')]
    const texts = contents.map((content) => {
      const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT)
      return walker.nextNode()
    })
    const range = document.createRange()
    range.setStart(texts[0], 0)
    range.setEnd(texts[1], Math.min(10, texts[1].textContent.length))
    const selection = window.getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
    document.dispatchEvent(new Event('selectionchange'))
  })
  await page.waitForTimeout(300)
  await expect(button).toHaveCount(0)

  await selectAssistantText(page, 8)
  await expect(button).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(button).toHaveCount(0)
})

test('selection toolbar can insert from the keyboard', async ({ page }) => {
  await configureApiKey(page)
  await sendPrompt(page, 'selection keyboard source')
  const input = page.locator('textarea')
  await input.fill('draft ')
  await selectAssistantText(page, 10)
  const button = selectionButton(page)
  await expect(button).toBeVisible()
  await page.getByRole('button', { name: /^(发送|Send)$/ }).focus()
  await page.keyboard.press('Tab')
  await expect(button).toBeFocused()
  await page.keyboard.press('Enter')

  await expect(input).toHaveValue(/^draft > /)
  await expect(input).toBeFocused()
})

test('selection toolbar is hidden while streaming', async ({ page }) => {
  await configureApiKey(page)
  const input = page.locator('textarea')
  await input.fill('[slow] selection during streaming')
  await input.press('Enter')

  const stop = page.getByRole('button', { name: stopButton })
  await expect(stop).toBeVisible({ timeout: 10_000 })
  await expect
    .poll(async () => (await page.locator(assistantContent).last().textContent())?.length ?? 0)
    .toBeGreaterThan(0)

  await selectAssistantText(page, 6)
  await page.waitForTimeout(300)
  await expect(selectionButton(page)).toHaveCount(0)
  await stop.click()
})
