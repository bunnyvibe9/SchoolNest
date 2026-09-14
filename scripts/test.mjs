import { spawnSync } from 'node:child_process'
const yarn = '.yarn/releases/yarn-4.9.4.cjs'
const run = (...args) =>
  spawnSync(process.execPath, [yarn, ...args], { stdio: 'inherit' }).status ?? 1
let status = run('native:node')
try {
  if (!status) status = run('vitest', 'run', ...process.argv.slice(2))
} finally {
  const rebuilt = run('native:electron')
  if (!status) status = rebuilt
}
process.exitCode = status
