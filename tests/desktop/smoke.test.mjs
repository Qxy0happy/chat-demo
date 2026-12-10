import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'

const repoRoot = resolve(import.meta.dirname, '../..')
const binary = join(repoRoot, 'desktop/bin/deepseek-chat-demo')

const gamescope = (() => {
  try {
    return execFileSync('which', ['gamescope'], { encoding: 'utf8' }).trim()
  } catch {
    return null
  }
})()

const skip = gamescope ? false : 'gamescope is required for the headless native smoke test'

const waitFor = async (predicate, { timeout = 30_000, interval = 100 } = {}) => {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    if (predicate()) {
      return
    }
    await new Promise((resolve) => setTimeout(resolve, interval))
  }
  throw new Error(`condition not met within ${timeout}ms`)
}

const stop = async (child) => {
  if (!child || child.exitCode !== null) {
    return
  }
  child.kill('SIGTERM')
  await Promise.race([once(child, 'exit'), new Promise((resolve) => setTimeout(resolve, 3000))])
  if (child.exitCode === null) {
    child.kill('SIGKILL')
  }
}

test(
  'desktop shell starts headlessly, creates its data directory and enforces single instance',
  { skip },
  async (t) => {
    const build = spawnSync('pnpm', ['run', 'build:gui'], {
      cwd: repoRoot,
      stdio: 'inherit',
    })
    assert.equal(build.status, 0, 'pnpm build:gui failed')

    const temp = mkdtempSync(join(tmpdir(), 'deepseek-wails-smoke-'))
    const env = {
      ...process.env,
      HOME: join(temp, 'home'),
      XDG_DATA_HOME: join(temp, 'data'),
      XDG_CACHE_HOME: join(temp, 'cache'),
      XDG_CONFIG_HOME: join(temp, 'config'),
      TMPDIR: join(temp, 'tmp'),
      WEBKIT_DISABLE_DMABUF_RENDERER: '1',
    }
    for (const directory of [env.HOME, env.TMPDIR]) {
      mkdirSync(directory, { recursive: true })
    }

    const launch = () =>
      spawn(gamescope, ['--backend', 'headless', '-W', '1280', '-H', '800', '--', binary], {
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
      })

    const first = launch()
    t.after(async () => {
      await stop(first)
      rmSync(temp, { recursive: true, force: true })
    })

    const storage = join(env.XDG_DATA_HOME, 'deepseek-chat-demo', 'storage')
    try {
      await waitFor(() => existsSync(storage))
    } catch (error) {
      const output = []
      first.stdout.on('data', (chunk) => output.push(chunk.toString()))
      first.stderr.on('data', (chunk) => output.push(chunk.toString()))
      throw new Error(`${error.message}\nfirst instance output:\n${output.join('')}`)
    }
    assert.equal(first.exitCode, null, 'first instance should still be running')

    const second = launch()
    const exitCode = await Promise.race([
      once(second, 'exit').then(([code]) => code),
      new Promise((resolve) =>
        setTimeout(() => {
          second.kill('SIGKILL')
          resolve('timeout')
        }, 20_000)
      ),
    ])
    assert.equal(exitCode, 0, 'second instance should exit cleanly after handing off')
    assert.equal(first.exitCode, null, 'first instance should survive the second launch')
    assert.ok(existsSync(storage), 'data directory should survive the second launch')
  }
)
