import { beforeEach, afterEach, expect, it } from 'vitest'
import { spawn } from 'node:child_process'
import {
  mkdtempSync,
  writeFileSync,
  renameSync,
  readFileSync,
  readdirSync,
  rmSync,
  existsSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { openDatabase } from '../src/main/database/database'
import { SetupService } from '../src/main/services/setup.service'
import { createSnapshot, verifySnapshot } from '../src/main/database/backup'
import {
  fileDigest,
  stageRestore,
  restoreFolder,
  type StagedRestore,
} from '../src/main/database/restore-stage'
import {
  recordRestoreIntent,
  readRestoreJournal,
  recoverOfflineRestore,
} from '../src/main/database/restore-journal'
import { setupInput } from './fixtures'
let root: string, folder: string, staged: StagedRestore, original: string, safety: string
const migrations = resolve('src/main/database/migrations')
beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'school-recovery-fault-'))
  const db = openDatabase(join(root, 'school.db'), migrations)
  try {
    await new SetupService(db.db).complete(setupInput)
    const schoolId = (db.sqlite.prepare('SELECT id FROM school').get() as { id: string }).id
    staged = await stageRestore(join(root, 'school.db'), root, migrations, schoolId)
    folder = restoreFolder(root, staged.id)
    db.sqlite.prepare('UPDATE school SET name_th=?').run('latest original')
    await createSnapshot(db.sqlite, join(folder, 'safety.db'), () => {}, schoolId)
  } finally {
    db.close()
  }
  original = await fileDigest(join(root, 'school.db'))
  safety = await fileDigest(join(folder, 'safety.db'))
  writeFileSync(join(root, 'staged.json'), JSON.stringify(staged))
  await recordRestoreIntent(root, staged)
})
afterEach(() => rmSync(root, { recursive: true, force: true }))
async function fault(operation: 'intent' | 'recover', name: string) {
  const child = spawn(
    process.execPath,
    ['--import', 'tsx', resolve('tests/fixtures/recovery-fault-child.ts'), root, operation, name],
    { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] },
  )
  const closed = new Promise<{ code: number | null; signal: string | null }>((resolve) =>
    child.once('close', (code, signal) => resolve({ code, signal })),
  )
  let message: { checkpoint?: string; result?: string; code?: string; hit?: boolean } | undefined
  let timedOut = false,
    killed = false
  const timer = setTimeout(() => {
    timedOut = true
    child.kill('SIGKILL')
  }, 12_000)
  try {
    child.on('message', (value) => {
      message = value as typeof message
      if (message?.checkpoint) killed = child.kill('SIGKILL')
    })
    // An error is reported by the close outcome; never leave a fixture child running on failure.
    child.on('error', () => {})
    const outcome = await closed
    expect(timedOut).toBe(false)
    expect(message).toBeDefined()
    if (name.startsWith('kill:')) {
      expect(message?.checkpoint).toBe(name.slice(5))
      expect(killed).toBe(true)
      if (process.platform !== 'win32') expect(outcome.signal).toBe('SIGKILL')
      expect(outcome.code === 0 && outcome.signal === null).toBe(false)
    } else {
      expect(outcome.code).toBe(0)
      expect(message).toMatchObject({ code: 'ENOSPC', hit: true })
    }
  } finally {
    clearTimeout(timer)
    child.kill('SIGKILL')
    await closed
  }
}
async function complete() {
  expect(await recoverOfflineRestore(root)).toBe('complete')
  expect(await fileDigest(join(root, 'school.db'))).toBe(staged.digest)
  expect(await fileDigest(join(folder, 'previous.db'))).toBe(original)
  expect(await fileDigest(join(folder, 'safety.db'))).toBe(safety)
  verifySnapshot(join(root, 'school.db'), staged.schoolId)
  expect(await recoverOfflineRestore(root)).toBe('complete')
}
it.each(['original-moved', 'candidate-installed', 'journal-published'])(
  'replays a real process death after %s',
  async (point) => {
    await fault('recover', `kill:${point}`)
    expect(existsSync(join(root, 'school.db'))).toBe(point !== 'original-moved')
    expect(existsSync(join(folder, 'candidate.db'))).toBe(point === 'original-moved')
    expect(await fileDigest(join(folder, 'previous.db'))).toBe(original)
    expect(readRestoreJournal(root)?.phase).toBe(
      point === 'journal-published' ? 'complete' : 'prepared',
    )
    await complete()
  },
  15_000,
)
it.each(['candidate-rejected', 'original-restored'])(
  'finishes rollback after process death at %s',
  async (point) => {
    renameSync(join(root, 'school.db'), join(folder, 'previous.db'))
    renameSync(join(folder, 'candidate.db'), join(root, 'school.db'))
    writeFileSync(join(folder, 'safety.db'), 'bad safety; preserve')
    await fault('recover', `kill:${point}`)
    expect(existsSync(join(root, 'school.db'))).toBe(point === 'original-restored')
    expect(existsSync(join(folder, 'previous.db'))).toBe(point === 'candidate-rejected')
    expect(readRestoreJournal(root)?.phase).toBe('prepared')
    expect(await recoverOfflineRestore(root)).toBe('aborted')
    expect(await fileDigest(join(root, 'school.db'))).toBe(original)
    expect(await fileDigest(join(folder, 'rejected.db'))).toBe(staged.digest)
    expect(readFileSync(join(folder, 'safety.db'), 'utf8')).toBe('bad safety; preserve')
    expect(await recoverOfflineRestore(root)).toBe('aborted')
  },
  15_000,
)
it.each(['write', 'sync'])(
  'retains the original on ENOSPC during intent journal %s',
  async (point) => {
    rmSync(join(root, 'restore-journal.json'))
    await fault('intent', `full:${point}`)
    expect(readRestoreJournal(root)).toBeUndefined()
    expect(await recoverOfflineRestore(root)).toBe('none')
    expect(await fileDigest(join(root, 'school.db'))).toBe(original)
    expect(await fileDigest(join(folder, 'candidate.db'))).toBe(staged.digest)
    expect(await fileDigest(join(folder, 'safety.db'))).toBe(safety)
    expect(readdirSync(root).some((name) => name.startsWith('.restore-journal-'))).toBe(false)
    await recordRestoreIntent(root, staged)
    await complete()
  },
  15_000,
)
it.each(['write', 'sync'])(
  'replays installed data after ENOSPC during terminal journal %s',
  async (point) => {
    await fault('recover', `full:${point}`)
    expect(readRestoreJournal(root)?.phase).toBe('prepared')
    await complete()
  },
  15_000,
)
it('preserves unknown primary bytes on replay after a real interrupted move', async () => {
  await fault('recover', 'kill:original-moved')
  expect(existsSync(join(root, 'school.db'))).toBe(false)
  writeFileSync(join(root, 'school.db'), 'unknown external data')
  await expect(recoverOfflineRestore(root)).rejects.toThrow('RESTORE_STATE_CONFLICT')
  expect(readFileSync(join(root, 'school.db'), 'utf8')).toBe('unknown external data')
  expect(await fileDigest(join(folder, 'previous.db'))).toBe(original)
  expect(await fileDigest(join(folder, 'candidate.db'))).toBe(staged.digest)
  expect(await fileDigest(join(folder, 'safety.db'))).toBe(safety)
}, 15_000)
