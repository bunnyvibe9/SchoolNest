import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { dirname } from 'node:path'
const require = createRequire(import.meta.url)
const cwd = dirname(require.resolve('better-sqlite3/package.json'))
const result = spawnSync(
  process.execPath,
  [require.resolve('node-gyp/bin/node-gyp.js'), 'rebuild', '--release'],
  {
    cwd,
    stdio: 'inherit',
    env: { ...process.env, npm_config_runtime: 'node', npm_config_target: process.versions.node },
  },
)
process.exit(result.status ?? 1)
