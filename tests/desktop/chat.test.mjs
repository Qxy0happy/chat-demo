import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { before, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { dismissStartupDialog, selectors, waitForApp, withApp } from './lib/app.mjs'
import { guiSkipReason, mockBinaryPath, repoRoot } from './lib/env.mjs'
import { MOCK_TITLE_PREFIX, mockReplyText, startMockApi } from './lib/mock-api.mjs'

const skip = guiSkipReason()

const stopButton = 'button[aria-label="停止生成"], button[aria-label="Stop"]'
const confirmButton =
  "//div[@role='dialog']//button[normalize-space()='Confirm' or normalize-space()='确认']"
const passwordInput = '[role="dialog"] input[type="password"]'
const assistantContent = '.ds-assistant-message-main-content'

const PROMPT = 'Hello desktop'
const SLOW_PROMPT = '[slow] keep streaming until stopped'

const bodyText = (driver) => driver.executeScript('return document.body.innerText')

/** 最后一条助手正文的纯文本；流式过程中内容会不断增长。 */
const lastAssistantText = (driver) =>
  driver.executeScript(
    `const nodes = document.querySelectorAll(${JSON.stringify(assistantContent)})
     return nodes.length === 0 ? '' : nodes[nodes.length - 1].textContent`
  )

/** 按真实用户路径配置 API Key：设置弹窗里输入，经 GET /models 校验后保存。 */
const configureApiKey = async (driver) => {
  await driver.waitUntil(async () => (await driver.findElementsCss(selectors.dialog)).length > 0, {
    timeout: 15_000,
    description: 'startup settings dialog',
  })
  const input = await driver.findCss(passwordInput)
  await driver.sendKeys(input, 'mock-api-key')
  await driver.waitUntil(
    async () => (await driver.findElements('xpath', confirmButton)).length > 0,
    { description: 'confirm button' }
  )
  await driver.clickXpath(confirmButton)
  // 校验通过后输入框换成掩码，再关闭弹窗
  await driver.waitUntil(async () => (await driver.findElementsCss(passwordInput)).length === 0, {
    timeout: 10_000,
    description: 'api key saved',
  })
  await driver.click(await driver.findCss(selectors.dialogClose))
  await driver.waitUntil(
    async () => (await driver.findElementsCss(selectors.dialog)).length === 0,
    { description: 'settings dialog closed' }
  )
}

const sendWithEnter = async (driver, prompt) => {
  const textarea = await driver.findCss(selectors.chatInput)
  // \uE007 是 WebDriver 的 Enter 键，触发输入框的发送逻辑
  await driver.sendKeys(textarea, `${prompt}\uE007`)
}

before(() => {
  if (skip) {
    return
  }
  if (existsSync(mockBinaryPath)) {
    return
  }
  process.stdout.write(
    `[test:chat] ${mockBinaryPath} missing, building with pnpm build:gui:mock ...\n`
  )
  const build = spawnSync('pnpm', ['run', 'build:gui:mock'], {
    cwd: repoRoot,
    stdio: 'inherit',
  })
  assert.equal(build.status, 0, 'pnpm build:gui:mock failed')
})

test(
  'GUI: desktop chat streams a reply, stops on demand and survives restart',
  { skip: skip ?? false },
  async (t) => {
    const mock = await startMockApi({ chunkDelayMs: 250 })
    try {
      await withApp(
        t,
        async (driver, { restart }) => {
          await configureApiKey(driver)
          const savedKey = await driver.executeScript(
            `return localStorage.getItem('chat-demo:api-key')`
          )
          assert.equal(savedKey, 'mock-api-key', 'API key should be saved by the settings dialog')

          // 1. 发送提问：用户消息立即出现，助手回复逐段到达
          await sendWithEnter(driver, PROMPT)
          await driver.waitUntil(async () => (await bodyText(driver)).includes(PROMPT), {
            timeout: 10_000,
            description: 'user message in the conversation',
          })
          await driver.waitUntil(
            async () => (await driver.findElementsCss(stopButton)).length > 0,
            { timeout: 10_000, description: 'stop button while generating' }
          )
          await driver.waitUntil(async () => (await lastAssistantText(driver)).length > 0, {
            timeout: 10_000,
            description: 'first streamed assistant text',
          })
          const firstLength = (await lastAssistantText(driver)).length
          await driver.waitUntil(
            async () => (await lastAssistantText(driver)).length > firstLength,
            { timeout: 10_000, description: 'assistant text to grow' }
          )
          const expectedReply = mockReplyText(PROMPT)
          await driver.waitUntil(
            async () => (await lastAssistantText(driver)).includes(expectedReply),
            { timeout: 20_000, description: 'complete streamed reply' }
          )
          await driver.waitUntil(
            async () => (await driver.findElementsCss(stopButton)).length === 0,
            { timeout: 10_000, description: 'stop button to disappear after completion' }
          )

          // 2. 慢速提问：停止按钮可见，点击后正文不再增长
          await sendWithEnter(driver, SLOW_PROMPT)
          await driver.waitUntil(
            async () => (await driver.findElementsCss(stopButton)).length > 0,
            { timeout: 10_000, description: 'stop button for slow reply' }
          )
          await driver.waitUntil(async () => (await lastAssistantText(driver)).length > 0, {
            timeout: 10_000,
            description: 'slow reply first chunk',
          })
          await driver.click(await driver.findCss(stopButton))
          await driver.waitUntil(
            async () => (await driver.findElementsCss(stopButton)).length === 0,
            { timeout: 10_000, description: 'stop button to disappear after stopping' }
          )
          const stoppedText = await lastAssistantText(driver)
          await sleep(1500)
          assert.equal(
            await lastAssistantText(driver),
            stoppedText,
            'assistant text must not grow after the stop button is clicked'
          )

          // 3. 同一数据目录重启：会话在侧边栏，消息仍可读取
          await restart()
          await waitForApp(driver)
          // 有 API Key 时不应再弹启动设置
          await dismissStartupDialog(driver)
          const title = `${MOCK_TITLE_PREFIX}: ${PROMPT.slice(0, 24)}`
          await driver.waitUntil(async () => (await bodyText(driver)).includes(title), {
            timeout: 15_000,
            description: 'session title in the sidebar after restart',
          })
          await driver.clickXpath(`//div[normalize-space()='${title}']`)
          await driver.waitUntil(
            async () => {
              const text = await bodyText(driver)
              return text.includes(PROMPT) && text.includes(expectedReply)
            },
            { timeout: 15_000, description: 'restored messages after restart' }
          )

          // mock 确实收到了预检、模型校验与消息请求，且来源是桌面固定源
          assert.ok(
            mock.requests.some((item) => item.method === 'OPTIONS' && item.path === '/models'),
            'expected a CORS preflight for GET /models'
          )
          assert.ok(
            mock.requests.some((item) => item.method === 'GET' && item.path === '/models'),
            'expected the settings dialog to verify the API key'
          )
          assert.ok(
            mock.requests.filter(
              (item) => item.method === 'POST' && item.path === '/anthropic/v1/messages'
            ).length >= 2,
            'expected both chat messages to reach the mock API'
          )
          assert.ok(
            mock.requests.some((item) => item.origin?.startsWith('tauri://')),
            `expected requests from the tauri origin, got ${JSON.stringify(mock.requests.map((item) => item.origin))}`
          )
        },
        { binary: mockBinaryPath }
      )
    } finally {
      await mock.close()
    }
  }
)
