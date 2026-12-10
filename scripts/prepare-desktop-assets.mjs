// Copy the current rspack output into the Go module so `go:embed` can see it.
// The destination is gitignored; build:gui and build:gui:mock call this before
// go build with dist and dist-test respectively.
import { cpSync, existsSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'

const source = resolve(process.argv[2] ?? 'dist')
const target = resolve('desktop/web')

if (!existsSync(join(source, 'index.html'))) {
  throw new Error(`frontend build missing: ${join(source, 'index.html')}`)
}

rmSync(target, { recursive: true, force: true })
cpSync(source, target, { recursive: true })
