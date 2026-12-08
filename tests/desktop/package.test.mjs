import { before, test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const tauriDir = join(repoRoot, 'src-tauri')
const bundleDir = join(tauriDir, 'target/release/bundle/pacman')
const packageVersion = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8')).version
const artifactName = `deepseek-chat-demo-${packageVersion}-1-x86_64.pkg.tar.zst`
const expectedDepends = ['gtk3', 'webkit2gtk-4.1', 'librsvg', 'xdg-utils']

const tempDirs = []

function makeTempDir(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

// Keep the working directories around when the run failed, so the artifacts and
// logs can be inspected. They only disappear after a fully green run.
process.on('exit', (code) => {
  for (const dir of tempDirs) {
    if (code === 0 && !process.env.KEEP_PKG_TEMP) {
      rmSync(dir, { recursive: true, force: true })
    } else {
      process.stderr.write(`kept temp dir: ${dir}\n`)
    }
  }
})

function buildPackage() {
  const pkgdest = makeTempDir('deepseek-pkg-dest-')

  execFileSync('pnpm', ['tauri', 'build', '--bundles', 'pacman'], {
    cwd: repoRoot,
    env: process.env,
    stdio: 'inherit',
  })

  assert.ok(
    existsSync(join(bundleDir, 'PKGBUILD')),
    `expected tauri to generate ${join(bundleDir, 'PKGBUILD')}`
  )

  const makepkg = spawnSync('makepkg', ['-f', '--noconfirm'], {
    cwd: bundleDir,
    env: { ...process.env, PKGDEST: pkgdest },
    encoding: 'utf8',
  })
  assert.equal(
    makepkg.status,
    0,
    `makepkg failed\nstdout:\n${makepkg.stdout}\nstderr:\n${makepkg.stderr}`
  )

  return join(pkgdest, artifactName)
}

function tarList(artifact) {
  return execFileSync('bsdtar', ['-tf', artifact], { encoding: 'utf8' }).split('\n').filter(Boolean)
}

function tarRead(artifact, entry) {
  return execFileSync('bsdtar', ['-xOf', artifact, entry], { encoding: 'utf8' })
}

let artifact
let entries

before(() => {
  if (process.env.DEEPSEEK_PKG) {
    artifact = resolve(process.env.DEEPSEEK_PKG)
    assert.ok(existsSync(artifact), `DEEPSEEK_PKG does not exist: ${artifact}`)
  } else {
    artifact = buildPackage()
  }

  assert.ok(existsSync(artifact), `package artifact missing: ${artifact}`)
  entries = tarList(artifact)
})

test('artifact name carries package name, version, release and architecture', () => {
  assert.equal(artifact.slice(artifact.lastIndexOf('/') + 1), artifactName)
})

test('.PKGINFO declares package metadata and runtime dependencies', () => {
  const pkginfo = tarRead(artifact, '.PKGINFO')
  const fields = new Map()
  for (const line of pkginfo.split('\n')) {
    const match = /^([a-z]+) = (.*)$/i.exec(line)
    if (!match) {
      continue
    }
    const [, key, value] = match
    if (!fields.has(key)) {
      fields.set(key, [])
    }
    fields.get(key).push(value)
  }
  const first = (key) => fields.get(key)?.[0]

  assert.equal(first('pkgname'), 'deepseek-chat-demo')
  assert.equal(first('pkgver'), `${packageVersion}-1`)
  assert.equal(first('pkgver')?.split('-').at(-1), '1')
  assert.equal(first('arch'), 'x86_64')

  const depends = fields.get('depend') ?? []
  for (const dep of expectedDepends) {
    assert.ok(depends.includes(dep), `missing dependency ${dep} in ${depends.join(', ')}`)
  }
})

test('package installs the binary, desktop entry, icons and license', () => {
  assert.ok(entries.includes('usr/bin/deepseek-chat-demo'), 'missing usr/bin/deepseek-chat-demo')

  const desktopEntries = entries.filter((entry) =>
    /^usr\/share\/applications\/[^/]+\.desktop$/.test(entry)
  )
  assert.equal(desktopEntries.length, 1, `desktop entries: ${desktopEntries.join(', ')}`)

  const iconEntries = entries.filter((entry) =>
    /^usr\/share\/icons\/hicolor\/\d+x\d+(@2)?\/apps\/deepseek-chat-demo\.png$/.test(entry)
  )
  const iconSizes = new Set(iconEntries.map((entry) => Number(/hicolor\/(\d+)x\d+/.exec(entry)[1])))
  assert.ok(iconEntries.length >= 3, `expected several icon sizes, got: ${iconEntries.join(', ')}`)
  for (const size of [32, 128, 512]) {
    assert.ok(iconSizes.has(size), `missing hicolor icon at ${size}px`)
  }

  assert.ok(
    entries.includes('usr/share/licenses/deepseek-chat-demo/LICENSE'),
    'missing usr/share/licenses/deepseek-chat-demo/LICENSE'
  )
})

test('package ships no build leftovers, dependencies or source maps', () => {
  for (const entry of entries) {
    assert.ok(!entry.split('/').includes('node_modules'), `node_modules in package: ${entry}`)
    assert.ok(!entry.startsWith('src-tauri/target'), `rust build output in package: ${entry}`)
    assert.ok(!entry.endsWith('.map'), `source map in package: ${entry}`)
  }
})

test('desktop entry validates and groups windows under the binary name', () => {
  const desktopEntry = entries.find((entry) =>
    /^usr\/share\/applications\/[^/]+\.desktop$/.test(entry)
  )
  assert.ok(desktopEntry, 'package has no desktop entry')

  const dir = makeTempDir('deepseek-desktop-')
  const desktopPath = join(dir, 'deepseek-chat-demo.desktop')
  const contents = tarRead(artifact, desktopEntry)
  writeFileSync(desktopPath, contents, 'utf8')

  const validate = spawnSync('desktop-file-validate', [desktopPath], { encoding: 'utf8' })
  assert.equal(
    validate.status,
    0,
    `desktop-file-validate failed\nstdout:\n${validate.stdout}\nstderr:\n${validate.stderr}`
  )
  assert.match(contents, /^StartupWMClass=deepseek-chat-demo$/m)
})
