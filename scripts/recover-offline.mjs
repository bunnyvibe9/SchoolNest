import { spawnSync } from 'node:child_process'
const run = (args, credentials = false) =>
  spawnSync(process.execPath, ['.yarn/releases/yarn-4.9.4.cjs', ...args], {
    // Build tools must never consume unattended credential input.
    stdio: [credentials ? 'inherit' : 'ignore', 'inherit', 'inherit'],
  }).status ?? 1
let status = run(['native:node'])
try {
  if (!status) status = run(['tsx', 'scripts/recover-offline.ts', ...process.argv.slice(2)], true)
} finally {
  const restored = run(['native:electron'])
  if (!status) status = restored
}
process.exitCode = status
