#!/usr/bin/env node
// GUI 测试入口：确保 debug 二进制存在，再从仓库根运行 node:test。
import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { binaryPath, guiSkipReason, needsRebuild, repoRoot } from './lib/env.mjs'

const skipReason = guiSkipReason()
if (!skipReason && needsRebuild(binaryPath)) {
  process.stdout.write(
    `[test:gui] ${binaryPath} is missing or stale, building with pnpm build:gui ...\n`
  )
  const build = spawnSync('pnpm', ['run', 'build:gui'], {
    cwd: repoRoot,
    stdio: 'inherit',
  })
  if (build.status !== 0) {
    process.exit(build.status ?? 1)
  }
}

// 只收集 GUI 用例：package.test.mjs 由 test:package 单独运行，避免 GUI 入口触发打包构建。
const guiTests = readdirSync(join(repoRoot, 'tests/desktop'))
  .filter((name) => name === 'gui.test.mjs' || name.endsWith('.gui.test.mjs'))
  .sort()
  .map((name) => join('tests/desktop', name))

const result = spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...guiTests], {
  cwd: repoRoot,
  stdio: 'inherit',
})
process.exit(result.status ?? 1)
