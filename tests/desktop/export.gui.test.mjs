import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { strToU8, zipSync } from 'fflate'
import { dismissStartupDialog, openSettings, selectors, withApp } from './lib/app.mjs'
import { guiSkipReason } from './lib/env.mjs'

const skip = guiSkipReason()

// 归档契约（src/services/chat/history/{paths,format,schema}.ts）：manifest →
// 会话 JSON → index → 会话图片目录。会话 ID 用于拼接条目名，不能含路径分隔符。
const SESSION_ID = 'fixture-session'
const SESSION_TITLE = 'Imported fixture session'
const FILE_ID = 'fixture-file'
const FILE_NAME = 'pixel.png'
const IMAGE_PATH = `chat_sessions/${SESSION_ID}_files/${FILE_ID}_${FILE_NAME}`
const NOTE_ID = 'fixture-note'
const NOTE_NAME = 'note.txt'
const NOTE_BODY = 'attachment body for the desktop shell\n'
const NOTE_PATH = `chat_sessions/${SESSION_ID}_files/${NOTE_ID}_${NOTE_NAME}`
const REPORT_ID = 'fixture-report'
// 非 ASCII 文件名走 `x-file-name` 请求头，必须经百分号编码后再解码。
const REPORT_NAME = '报告 note.txt'
const REPORT_BODY = 'non-ascii attachment body\n'
const REPORT_PATH = `chat_sessions/${SESSION_ID}_files/${REPORT_ID}_${REPORT_NAME}`
const SESSION_PATH = `chat_sessions/${SESSION_ID}.json`
const STAMP = '2026-12-01T10:00:00.000Z'

/** 1×1 透明 PNG：真实图片字节，导入端据此补充 image/png，预览用 `<img>` 渲染。 */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
)

const sessionFile = {
  id: SESSION_ID,
  title: SESSION_TITLE,
  pinned: false,
  current_message_id: 2,
  inserted_at: STAMP,
  updated_at: STAMP,
  messages: [
    {
      id: 1,
      parent_id: null,
      role: 'USER',
      status: 'FINISHED',
      thinking_enabled: false,
      search_enabled: false,
      accumulated_token_usage: 0,
      inserted_at: STAMP,
      fragments: [
        {
          type: 'FILE',
          files: [
            {
              id: FILE_ID,
              file_name: FILE_NAME,
              file_size: PNG.length,
              token_usage: null,
              inserted_at: STAMP,
              export_path: IMAGE_PATH,
              is_image: true,
              width: 1,
              height: 1,
            },
            {
              // 归档把原件存进会话目录；界面按扩展名把 note.txt 渲染成可下载文件卡片。
              id: NOTE_ID,
              file_name: NOTE_NAME,
              file_size: Buffer.byteLength(NOTE_BODY),
              token_usage: null,
              inserted_at: STAMP,
              export_path: NOTE_PATH,
              is_image: true,
              width: null,
              height: null,
            },
            {
              // 非 ASCII 文件名，覆盖请求头编码与 Rust 侧解码。
              id: REPORT_ID,
              file_name: REPORT_NAME,
              file_size: Buffer.byteLength(REPORT_BODY),
              token_usage: null,
              inserted_at: STAMP,
              export_path: REPORT_PATH,
              is_image: true,
              width: null,
              height: null,
            },
          ],
        },
        { type: 'REQUEST', content: 'Fixture question with an image attachment' },
      ],
    },
    {
      id: 2,
      parent_id: 1,
      role: 'ASSISTANT',
      status: 'FINISHED',
      thinking_enabled: false,
      search_enabled: false,
      accumulated_token_usage: 0,
      inserted_at: STAMP,
      fragments: [{ type: 'RESPONSE', content: 'Fixture answer' }],
    },
  ],
}

const sessionIndex = [
  {
    id: SESSION_ID,
    title: SESSION_TITLE,
    pinned: false,
    message_count: 2,
    inserted_at: STAMP,
    updated_at: STAMP,
  },
]

const json = (value) => strToU8(JSON.stringify(value))

/** 按真实归档契约生成可被现有导入流程识别的 ZIP。 */
const writeFixtureZip = (root) => {
  const path = join(root, 'fixture-history.zip')
  const archive = zipSync({
    'manifest.json': json({ export_format_version: 3 }),
    [SESSION_PATH]: json(sessionFile),
    'chat_session_index.json': json(sessionIndex),
    [IMAGE_PATH]: new Uint8Array(PNG),
    [NOTE_PATH]: new Uint8Array(Buffer.from(NOTE_BODY)),
    [REPORT_PATH]: new Uint8Array(Buffer.from(REPORT_BODY)),
  })
  writeFileSync(path, archive)
  return path
}

const localDate = (date) =>
  [
    String(date.getFullYear()).padStart(4, '0'),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')

const exportName = () => `deepseek_data-${localDate(new Date())}.zip`

const downloadEntries = (directory) => (existsSync(directory) ? readdirSync(directory).sort() : [])

const settingsDataTab =
  "//button[@role='tab' and " +
  "(contains(normalize-space(.), 'Data') or contains(normalize-space(.), '数据管理'))]"
const importButton =
  "//div[@role='dialog']//button[contains(normalize-space(.), 'Upload') or " +
  "contains(normalize-space(.), '上传')]"
const confirmImportButton =
  "//div[@role='dialog']//button[normalize-space()='Import' or normalize-space()='确认导入']"
const exportButton =
  "//div[@role='dialog']//button[contains(normalize-space(.), 'Download') or " +
  "contains(normalize-space(.), '下载')]"
const importedStatus = /Imported 1 chat|已导入 1 个对话/
const exportFailedStatus = /Export failed|导出失败/

const openDataSection = async (driver) => {
  await openSettings(driver, { pointer: false })
  await driver.clickXpath(settingsDataTab)
  await driver.waitUntil(
    async () =>
      (await driver.findElements('xpath', importButton)).length > 0 &&
      (await driver.findElements('xpath', exportButton)).length > 0,
    { description: 'data settings section' }
  )
}

/** 选文件走隐藏的 ZIP 输入；测试里临时取消 hidden 以便 WebDriver 发送路径。 */
const importZip = async (driver, zipPath) => {
  await driver.executeScript(`
    const input = document.querySelector('input[type=file][accept*=".zip"]')
    if (input) { input.hidden = false; input.style.display = 'block' }
  `)
  const input = await driver.findCss('input[type=file][accept*=".zip"]')
  await driver.sendKeys(input, zipPath)
  await driver.waitUntil(
    async () => (await driver.findElements('xpath', confirmImportButton)).length > 0,
    { description: 'import confirmation dialog' }
  )
  await driver.clickXpath(confirmImportButton)
  await driver.waitUntil(
    async () => importedStatus.test(await driver.executeScript('return document.body.innerText')),
    { timeout: 15_000, description: 'import completed' }
  )
}

const bodyText = (driver) => driver.executeScript('return document.body.innerText')

const clickSession = (driver, title) => driver.clickXpath(`//*[normalize-space(text())='${title}']`)

test(
  'GUI: export writes a valid archive to downloads and a fresh import restores it',
  { skip: skip ?? false },
  async (t) => {
    const root = mkdtempSync(join(tmpdir(), 'chat-demo-export-'))
    const home = join(root, 'home')
    mkdirSync(home)
    const fixture = writeFixtureZip(root)
    const downloads = join(home, 'Downloads')
    let exportedZip
    try {
      await withApp(
        t,
        async (driver, { configHome }) => {
          await dismissStartupDialog(driver, { pointer: false })

          await openDataSection(driver)
          await importZip(driver, fixture)
          await driver.click(await driver.findCss(selectors.dialogClose))
          await driver.waitUntil(async () => (await bodyText(driver)).includes(SESSION_TITLE), {
            description: 'imported session in the sidebar',
          })

          // 附件预览：打开会话，点击图片缩略图，应在新窗口里显示同源 blob: 地址。
          await clickSession(driver, SESSION_TITLE)
          await driver.waitUntil(
            async () =>
              (await bodyText(driver)).includes('Fixture question with an image attachment'),
            { description: 'imported session content' }
          )
          const mainHandle = await driver.getWindowHandle()
          await driver.click(await driver.findCss('a[title="pixel.png"]'))
          const handles = await driver.waitUntil(
            async () => {
              const current = await driver.getWindowHandles()
              return current.length > 1 ? current : null
            },
            { timeout: 10_000, description: 'imported image preview window' }
          )
          const previewHandle = handles.find((handle) => handle !== mainHandle)
          await driver.switchToWindow(previewHandle)
          const previewUrl = await driver.getCurrentUrl()
          assert.ok(previewUrl.startsWith('blob:'), `preview URL should be a blob: ${previewUrl}`)
          assert.ok(
            await driver.executeScript('return !!document.querySelector("img")'),
            'preview window should render the image'
          )
          await driver.closeWindow()
          await driver.switchToWindow(mainHandle)
          assert.ok(
            await driver.executeScript('return !!document.querySelector("textarea")'),
            'app should stay responsive after the preview'
          )

          // 非图片附件走 `<a download>`；桌面壳同样交给保存命令，写入系统下载目录。
          // 第二个附件使用非 ASCII 文件名，验证请求头百分号编码。
          for (const [name, body] of [
            [NOTE_NAME, NOTE_BODY],
            [REPORT_NAME, REPORT_BODY],
          ]) {
            const attachmentLink = `a[download="${name}"]`
            await driver.waitUntil(
              async () => (await driver.findElementsCss(attachmentLink)).length > 0,
              { description: `imported attachment download link for ${name}` }
            )
            await driver.executeScript(
              `document.querySelector(${JSON.stringify(attachmentLink)}).click()`
            )
            const savedAttachment = await driver.waitUntil(
              () => {
                const path = join(downloads, name)
                return existsSync(path) ? path : null
              },
              {
                timeout: 15_000,
                description: `attachment ${name} saved to the downloads directory`,
              }
            )
            assert.equal(readFileSync(savedAttachment, 'utf8'), body)
          }
          const afterDownloads = await bodyText(driver)
          assert.ok(
            !/Failed to save the file|保存文件失败/.test(afterDownloads),
            'saving attachments must not show the download failure toast'
          )

          await openDataSection(driver)
          await driver.clickXpath(exportButton)
          const name = exportName()
          const path = await driver.waitUntil(
            () => {
              const found = downloadEntries(downloads).find((entry) => entry === name)
              return found ? join(downloads, found) : null
            },
            { timeout: 20_000, description: `exported archive ${name} in ${downloads}` }
          )
          exportedZip = path

          const listing = execFileSync('bsdtar', ['-tf', path], { encoding: 'utf8' })
            .split('\n')
            .filter(Boolean)
          for (const entry of ['manifest.json', 'chat_session_index.json', SESSION_PATH]) {
            assert.ok(listing.includes(entry), `exported archive should contain ${entry}`)
          }
          assert.ok(listing.includes(IMAGE_PATH), 'exported archive should contain the attachment')

          // 导出内容必须能被现有导入流程接受：在全新的数据目录里再导一次。
          t.diagnostic(`exported ${path} from ${configHome}`)
        },
        { env: { HOME: home } }
      )

      assert.ok(exportedZip, 'export should have produced an archive')

      const freshHome = join(root, 'fresh-home')
      mkdirSync(freshHome)
      await withApp(
        t,
        async (driver) => {
          await dismissStartupDialog(driver, { pointer: false })
          await openDataSection(driver)
          await importZip(driver, exportedZip)
          await driver.click(await driver.findCss(selectors.dialogClose))
          await driver.waitUntil(async () => (await bodyText(driver)).includes(SESSION_TITLE), {
            description: 'session restored from the exported archive',
          })
          await clickSession(driver, SESSION_TITLE)
          await driver.waitUntil(async () => (await bodyText(driver)).includes('Fixture answer'), {
            description: 'restored session content',
          })
        },
        { env: { HOME: freshHome } }
      )
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }
)

test(
  'GUI: export honors XDG_DOWNLOAD_DIR from user-dirs.dirs',
  { skip: skip ?? false },
  async (t) => {
    const root = mkdtempSync(join(tmpdir(), 'chat-demo-export-xdg-'))
    const home = join(root, 'home')
    mkdirSync(home)
    const fixture = writeFixtureZip(root)
    const configuredDownloads = join(home, 'dl')
    try {
      await withApp(
        t,
        async (driver) => {
          await dismissStartupDialog(driver, { pointer: false })
          await openDataSection(driver)
          await importZip(driver, fixture)
          await driver.click(await driver.findCss(selectors.dialogClose))

          await openDataSection(driver)
          await driver.clickXpath(exportButton)
          const name = exportName()
          const path = await driver.waitUntil(
            () => {
              const found = downloadEntries(configuredDownloads).find((entry) => entry === name)
              return found ? join(configuredDownloads, found) : null
            },
            {
              timeout: 20_000,
              description: `exported archive ${name} in XDG_DOWNLOAD_DIR ${configuredDownloads}`,
            }
          )
          assert.ok(existsSync(path))
          assert.equal(
            existsSync(join(home, 'Downloads')),
            false,
            'the ~/Downloads fallback must not be used when XDG_DOWNLOAD_DIR is set'
          )
        },
        {
          env: { HOME: home },
          prepare: (configHome) =>
            writeFileSync(
              join(configHome, 'user-dirs.dirs'),
              'XDG_DOWNLOAD_DIR="$HOME/dl"\n',
              'utf8'
            ),
        }
      )
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }
)

test(
  'GUI: a failed export reports an error and leaves no partial file',
  { skip: skip ?? false },
  async (t) => {
    const root = mkdtempSync(join(tmpdir(), 'chat-demo-export-fail-'))
    const home = join(root, 'home')
    mkdirSync(home)
    // 下载目录被同名普通文件占位 → 无法创建目录，导出必须失败而不是静默丢弃。
    const downloads = join(home, 'Downloads')
    writeFileSync(downloads, 'not a directory')
    const fixture = writeFixtureZip(root)
    try {
      await withApp(
        t,
        async (driver) => {
          await dismissStartupDialog(driver, { pointer: false })
          await openDataSection(driver)
          await importZip(driver, fixture)
          await driver.click(await driver.findCss(selectors.dialogClose))

          await openDataSection(driver)
          await driver.clickXpath(exportButton)
          await driver.waitUntil(async () => exportFailedStatus.test(await bodyText(driver)), {
            timeout: 20_000,
            description: 'visible export failure status',
          })
          // 失败不得留下部分文件，也不得把下载目录替换掉。
          assert.equal(readFileSync(downloads, 'utf8'), 'not a directory')
          assert.deepEqual(
            readdirSync(home).filter((entry) => entry.startsWith('deepseek_data-')),
            [],
            'a failed export must not leave a partial archive'
          )
          assert.ok(
            await driver.executeScript('return !!document.querySelector("textarea")'),
            'app should stay responsive after the failed export'
          )
        },
        { env: { HOME: home } }
      )
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  }
)
