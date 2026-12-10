import { spawn, execFileSync } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'
import { join } from 'node:path'

const root = process.cwd()
const desktop = join(root, 'desktop')
const frontendUrl = 'http://localhost:8090'
const children = new Set()
let stopping = false

const stopAll = () => {
  for (const child of children) {
    try {
      process.kill(-child.pid, 'SIGTERM')
    } catch {
      child.kill('SIGTERM')
    }
  }
}

const forceKill = () => {
  for (const child of children) {
    try {
      process.kill(-child.pid, 'SIGKILL')
    } catch {
      child.kill('SIGKILL')
    }
  }
}

const run = (command, args, options = {}) => {
  const child = spawn(command, args, {
    cwd: root,
    stdio: 'inherit',
    detached: true,
    ...options,
  })
  children.add(child)
  child.on('exit', (code, signal) => {
    children.delete(child)
    if (!stopping) {
      stopping = true
      stopAll()
      setTimeout(forceKill, 2000).unref()
      process.exitCode = code ?? (signal ? 1 : 0)
    }
  })
  return child
}

const shutdown = () => {
  if (stopping) {
    return
  }
  stopping = true
  stopAll()
  // Wails dev mode keeps its file watcher alive after the app quits, so a
  // second SIGINT would be needed on the terminal. Force it down instead.
  setTimeout(forceKill, 2000).unref()
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

const waitForFrontend = async () => {
  for (let attempt = 0; attempt < 240; attempt += 1) {
    if (stopping) {
      return false
    }
    try {
      const response = await fetch(`${frontendUrl}/`, { signal: AbortSignal.timeout(1000) })
      if (response.ok) {
        return true
      }
    } catch {
      // rspack is still starting, or the response is slower than the probe.
    }
    await sleep(250)
  }
  return false
}

run('pnpm', ['run', 'dev'])
if (!(await waitForFrontend())) {
  if (!stopping) {
    process.stderr.write(`dev server did not answer on ${frontendUrl}\n`)
    process.exitCode = 1
  }
  shutdown()
  setTimeout(() => process.exit(0), 2500)
} else {
  execFileSync('go', ['build', '-o', 'bin/deepseek-chat-demo-dev', '.'], {
    cwd: desktop,
    stdio: 'inherit',
  })
  if (stopping) {
    setTimeout(() => process.exit(0), 2500)
  } else {
    run('./bin/deepseek-chat-demo-dev', [], {
      cwd: desktop,
      env: { ...process.env, FRONTEND_DEVSERVER_URL: frontendUrl },
    })
  }
}
