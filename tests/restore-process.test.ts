import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { EventEmitter } from 'node:events'
import { existsSync, mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
const fork = vi.hoisted(() => vi.fn())
vi.mock('electron', () => ({ utilityProcess: { fork } }))
import {
  stageRestoreInUtility,
  snapshotFilesInUtility,
  recordRestoreIntentInUtility,
} from '../src/main/database/restore-process'
const schoolId = '00000000-0000-4000-8000-000000000001'
let root: string,
  child: EventEmitter & { postMessage: ReturnType<typeof vi.fn>; kill: ReturnType<typeof vi.fn> }
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'school-restore-process-'))
  child = Object.assign(new EventEmitter(), { postMessage: vi.fn(), kill: vi.fn(() => true) })
  fork.mockReset().mockReturnValue(child)
})
afterEach(() => {
  vi.useRealTimers()
  rmSync(root, { recursive: true, force: true })
})
function start() {
  const pending = stageRestoreInUtility(
    join(root, 'source.db'),
    root,
    join(root, 'migrations'),
    schoolId,
  )
  child.emit('spawn')
  const { id } = child.postMessage.mock.calls[0]![0] as { id: string }
  return {
    pending,
    folder: join(root, '.restore', id),
    result: { id, schoolId, digest: 'a'.repeat(64), sourceMigrations: 17, migrations: 17 },
  }
}
it('owns the folder before spawn and waits for acknowledged clean exit before publication', async () => {
  const { pending, folder, result } = start()
  expect(existsSync(folder)).toBe(true)
  let settled = false
  void pending.then(() => {
    settled = true
  })
  child.emit('message', { ok: true, result })
  expect(child.postMessage).toHaveBeenLastCalledWith('finish')
  await Promise.resolve()
  expect(settled).toBe(false)
  child.emit('exit', 0)
  await expect(pending).resolves.toEqual(result)
  expect(existsSync(folder)).toBe(true)
})
it.each([
  'crash',
  'empty-exit',
  'after-result-crash',
  'bad-owner',
  'bad-id',
  'bad-data',
  'duplicate',
  'error',
  'timeout',
])('rejects %s and cleans only after the process has exited', async (reason) => {
  vi.useFakeTimers()
  const { pending, folder, result } = start()
  const rejected = expect(pending).rejects.toHaveProperty('code')
  if (reason === 'after-result-crash' || reason === 'duplicate')
    child.emit('message', { ok: true, result })
  if (reason === 'duplicate') child.emit('message', { ok: true, result })
  if (reason === 'bad-owner')
    child.emit('message', { ok: true, result: { ...result, schoolId: result.id } })
  if (reason === 'bad-id') child.emit('message', { ok: true, result: { ...result, id: schoolId } })
  if (reason === 'bad-data')
    child.emit('message', { ok: true, result: { ...result, digest: 'bad' } })
  if (reason === 'error')
    child.emit('error', 'FatalError', '/private/path', 'private diagnostic report')
  if (reason === 'timeout') vi.advanceTimersByTime(10 * 60_000)
  expect(existsSync(folder)).toBe(true)
  if (!['crash', 'empty-exit', 'after-result-crash'].includes(reason))
    expect(child.kill).toHaveBeenCalled()
  child.emit('exit', reason === 'empty-exit' ? 0 : 1)
  await rejected
  expect(existsSync(folder)).toBe(false)
})
it.each(['verify', 'finalize'] as const)(
  'waits for %s exit and never deletes an existing target on failure',
  async (operation) => {
    const file = join(root, 'existing.db')
    writeFileSync(file, 'preserve')
    const pending = snapshotFilesInUtility[operation](file, schoolId)
    const rejected = expect(pending).rejects.toHaveProperty('code', 'RESTORE_WORKER_EXIT')
    child.emit('spawn')
    expect(child.postMessage).toHaveBeenCalledWith({ operation, file, schoolId })
    child.emit('message', { ok: true, result: null })
    child.emit('exit', 1)
    await rejected
    expect(readFileSync(file, 'utf8')).toBe('preserve')
  },
)
it('preserves post-close recovery files when intent exits unsuccessfully after a reply', async () => {
  const file = join(root, 'restore-journal.json')
  writeFileSync(file, 'preserve durable intent')
  const staged = {
    id: schoolId,
    schoolId,
    digest: 'a'.repeat(64),
    sourceMigrations: 17,
    migrations: 17,
  }
  const pending = recordRestoreIntentInUtility(root, staged)
  const rejected = expect(pending).rejects.toHaveProperty('code', 'RESTORE_WORKER_EXIT')
  child.emit('spawn')
  expect(child.postMessage).toHaveBeenCalledWith({ operation: 'intent', root, staged })
  child.emit('message', { ok: true, result: null })
  child.emit('exit', 1)
  await rejected
  expect(readFileSync(file, 'utf8')).toBe('preserve durable intent')
})
it('rejects a stage-shaped response to a verify request', async () => {
  const pending = snapshotFilesInUtility.verify(join(root, 'existing.db'), schoolId)
  const rejected = expect(pending).rejects.toHaveProperty('code', 'RESTORE_WORKER_PROTOCOL_ERROR')
  child.emit('spawn')
  child.emit('message', {
    ok: true,
    result: {
      id: schoolId,
      schoolId,
      digest: 'a'.repeat(64),
      sourceMigrations: 17,
      migrations: 17,
    },
  })
  expect(child.kill).toHaveBeenCalled()
  child.emit('exit', 0)
  await rejected
})
it('retains safe validation codes and handles synchronous fork failure', async () => {
  const { pending, folder } = start()
  const rejected = expect(pending).rejects.toMatchObject({ code: 'RESTORE_SCHEMA_MISMATCH' })
  child.emit('message', { ok: false, code: 'RESTORE_SCHEMA_MISMATCH' })
  child.emit('exit', 1)
  await rejected
  expect(existsSync(folder)).toBe(false)
  fork.mockImplementationOnce(() => {
    throw Error('spawn failed')
  })
  await expect(
    stageRestoreInUtility(join(root, 'source.db'), root, join(root, 'migrations'), schoolId),
  ).rejects.toThrow('spawn failed')
})
