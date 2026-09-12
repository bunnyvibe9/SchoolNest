import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'

// Fault fixture only: represents a confirmed, drained operation interrupted after moving the original.
// This is not a substitute for the pending password/maintenance/restore UI tests.
export function interruptedRestoreFixture(root: string) {
  const primary = join(root, 'school.db'),
    id = randomUUID(),
    folder = join(root, '.restore', id)
  if (existsSync(`${primary}-wal`) || existsSync(`${primary}-shm`))
    throw Error('Fixture requires closed SQLite')
  const current = new DatabaseSync(primary)
  try {
    current.prepare('UPDATE school SET name_th=?').run('ข้อมูลใหม่ก่อนกู้คืน')
  } finally {
    current.close()
  }
  if (existsSync(`${primary}-wal`)) throw Error('Fixture WAL was not checkpointed')
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  const backup = readdirSync(join(root, 'backups')).find((name) => name.startsWith('manual-'))!
  copyFileSync(join(root, 'backups', backup), join(folder, 'candidate.db'))
  copyFileSync(primary, join(folder, 'safety.db'))
  const safety = new DatabaseSync(join(folder, 'safety.db'))
  try {
    safety.exec('PRAGMA journal_mode=DELETE')
  } finally {
    safety.close()
  }
  const candidate = new DatabaseSync(join(folder, 'candidate.db'), { readOnly: true })
  let schoolId: string
  try {
    schoolId = String(candidate.prepare('SELECT id FROM school').get()!.id)
  } finally {
    candidate.close()
  }
  const hash = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex')
  writeFileSync(
    join(root, 'restore-journal.json'),
    JSON.stringify({
      version: 1,
      phase: 'prepared',
      id,
      schoolId,
      original: hash(primary),
      candidate: hash(join(folder, 'candidate.db')),
      safety: hash(join(folder, 'safety.db')),
    }),
    { mode: 0o600 },
  )
  renameSync(primary, join(folder, 'previous.db'))
}
