// Test-only fault boundary runner. Never shipped or pointed at a real profile.
import { createRequire, syncBuiltinESMExports } from 'node:module'
import { basename, join } from 'node:path'
import { readFileSync } from 'node:fs'
import { recordRestoreIntent, recoverOfflineRestore } from '../../src/main/database/restore-journal'
import type { StagedRestore } from '../../src/main/database/restore-stage'
const [root, operation, fault] = process.argv.slice(2)
if (
  !root ||
  !basename(root).startsWith('school-recovery-fault-') ||
  !process.send ||
  !['intent', 'recover'].includes(operation ?? '') ||
  !fault
)
  throw Error('FAULT_ARGUMENTS')
const fs = createRequire(import.meta.url)('node:fs') as typeof import('node:fs')
const rename = fs.renameSync,
  write = fs.writeFileSync,
  open = fs.openSync,
  sync = fs.fsyncSync
const paths = new Map<number, string>()
let hit = false
const parked = Symbol('test-only pause')
function checkpoint(name: string) {
  if (hit || fault !== `kill:${name}`) return
  hit = true
  // Notify only after the actual syscall, then park until the supervisor kills this PID.
  process.send!({ checkpoint: name }, () =>
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0),
  )
  throw parked // Unwind before another filesystem mutation; journal temporary has already been renamed.
}
function full() {
  hit = true
  throw Object.assign(Error('ENOSPC'), { code: 'ENOSPC' })
}
fs.renameSync = (from, to) => {
  rename(from, to)
  const target = basename(String(to))
  if (target === 'previous.db') checkpoint('original-moved')
  else if (target === 'rejected.db') checkpoint('candidate-rejected')
  else if (target === 'school.db')
    checkpoint(
      basename(String(from)) === 'previous.db' ? 'original-restored' : 'candidate-installed',
    )
  else if (target === 'restore-journal.json') checkpoint('journal-published')
}
fs.writeFileSync = (...args: Parameters<typeof write>) => {
  if (fault === 'full:write' && String(args[0]).includes('.restore-journal-')) {
    write(args[0], '{', args[2]) // Partial temporary file, never a forged complete journal.
    full()
  }
  write(...args)
}
fs.openSync = (...args: Parameters<typeof open>) => {
  const fd = open(...args)
  paths.set(fd, String(args[0]))
  return fd
}
fs.fsyncSync = (fd) => {
  if (fault === 'full:sync' && paths.get(fd)?.includes('.restore-journal-')) full()
  sync(fd)
}
syncBuiltinESMExports()
try {
  const result =
    operation === 'intent'
      ? await recordRestoreIntent(
          root,
          JSON.parse(readFileSync(join(root, 'staged.json'), 'utf8')) as StagedRestore,
        )
      : await recoverOfflineRestore(root)
  process.send!({ result: result ?? 'prepared', hit }, () => process.disconnect())
} catch (error) {
  if (error === parked) await new Promise<never>(() => {})
  const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : 'FAILED'
  process.send!({ code: /^[A-Z][A-Z0-9_]{0,79}$/.test(code) ? code : 'FAILED', hit }, () =>
    process.disconnect(),
  )
}
