import { spawnSync } from 'node:child_process'
import { createReadStream, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'

const [arch = process.arch, ...extra] = process.argv.slice(2)
if (extra.length || !['arm64', 'x64', 'all'].includes(arch)) {
  console.error('Usage: yarn dist:mac [arm64|x64|all]')
  process.exit(1)
}
if (process.platform !== 'darwin') {
  console.error('Build macOS packages on a Mac.')
  process.exit(1)
}
const run = (...args) =>
  spawnSync(process.execPath, ['.yarn/releases/yarn-4.9.4.cjs', ...args], {
    stdio: 'inherit',
    env: { ...process.env, CSC_IDENTITY_AUTO_DISCOVERY: 'false' },
  }).status ?? 1
const architectures = arch === 'all' ? ['arm64', 'x64'] : [arch]
let status = run('build')
try {
  if (!status)
    status = run(
      'electron-builder',
      '--mac',
      ...architectures.map((value) => `--${value}`),
      '--publish',
      'never',
    )
  if (!status) {
    const { version } = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    )
    for (const architecture of architectures) {
      const stem = `School-Manager-${version}-${architecture}`,
        lines = []
      for (const ext of ['dmg', 'zip']) {
        const name = `${stem}.${ext}`,
          hash = createHash('sha256')
        for await (const chunk of createReadStream(join('release', name))) hash.update(chunk)
        lines.push(`${hash.digest('hex')}  ${name}`)
      }
      writeFileSync(join('release', `${stem}.sha256`), `${lines.join('\n')}\n`)
    }
  }
} finally {
  // Cross-building can leave better-sqlite3 compiled for the other architecture.
  const restored = run('native:electron')
  if (!status) status = restored
}
process.exitCode = status
