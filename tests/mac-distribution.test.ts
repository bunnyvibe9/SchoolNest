import { expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'

it.each([['unknown'], ['all', 'unexpected']])(
  'rejects invalid Mac build arguments before invoking build tools: %s',
  (...args) => {
    const result = spawnSync(process.execPath, ['scripts/dist-mac.mjs', ...args], {
      encoding: 'utf8',
    })
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('Usage: yarn dist:mac [arm64|x64|all]')
    expect(result.stdout).toBe('')
  },
)
