import { beforeEach, afterEach, expect, it } from 'vitest'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import Database from 'better-sqlite3'
import { openDatabase } from '../src/main/database/database'
import { createSnapshot, verifySnapshot } from '../src/main/database/backup'
import { fileDigest, restoreFolder, stageRestore } from '../src/main/database/restore-stage'
import { recordRestoreIntent, recoverOfflineRestore } from '../src/main/database/restore-journal'
import { SetupService } from '../src/main/services/setup.service'
import { setupInput } from './fixtures'
let root: string, connection: ReturnType<typeof openDatabase>, schoolId: string
const migrations = resolve('src/main/database/migrations')
beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'school-restore-'))
  connection = openDatabase(join(root, 'school.db'), migrations)
  await new SetupService(connection.db).complete(setupInput)
  schoolId = (connection.sqlite.prepare('SELECT id FROM school').get() as { id: string }).id
})
afterEach(() => {
  if (connection.sqlite.open) connection.close()
  rmSync(root, { recursive: true, force: true })
})
const stage = () => stageRestore(join(root, 'school.db'), root, migrations, schoolId)
function name(path: string) {
  const db = new Database(path, { readonly: true, fileMustExist: true })
  try {
    return (db.prepare('SELECT name_th FROM school').get() as { name_th: string }).name_th
  } finally {
    db.close()
  }
}
async function prepared() {
  const result = await stage(),
    folder = restoreFolder(root, result.id)
  connection.sqlite.prepare('UPDATE school SET name_th=?').run('ก่อนกู้คืน')
  await createSnapshot(connection.sqlite, join(folder, 'safety.db'), () => {}, schoolId)
  connection.close()
  await recordRestoreIntent(root, result)
  return { result, folder }
}
it('stages live WAL data without touching the source and returns a verified portable candidate', async () => {
  connection.sqlite.prepare('UPDATE school SET name_th=?').run('ข้อมูลใน WAL')
  const before = await fileDigest(join(root, 'school.db')),
    wal = await fileDigest(join(root, 'school.db-wal'))
  const result = await stage(),
    path = join(restoreFolder(root, result.id), 'candidate.db')
  verifySnapshot(path, schoolId)
  expect(name(path)).toBe('ข้อมูลใน WAL')
  expect(await fileDigest(path)).toBe(result.digest)
  expect(await fileDigest(join(root, 'school.db'))).toBe(before)
  expect(await fileDigest(join(root, 'school.db-wal'))).toBe(wal)
  expect(readdirSync(restoreFolder(root, result.id))).toEqual(['candidate.db'])
  expect(result.sourceMigrations).toBe(result.migrations)
})
it('migrates a genuine known older schema only in staging', async () => {
  const subset = join(root, 'legacy-migrations'),
    legacyFile = join(root, 'legacy.db')
  mkdirSync(join(subset, 'meta'), { recursive: true })
  const journal = JSON.parse(readFileSync(join(migrations, 'meta/_journal.json'), 'utf8')) as {
    entries: { tag: string }[]
  }
  journal.entries = journal.entries.filter((entry) => entry.tag < '0015')
  writeFileSync(join(subset, 'meta/_journal.json'), JSON.stringify(journal))
  for (const entry of journal.entries)
    copyFileSync(join(migrations, `${entry.tag}.sql`), join(subset, `${entry.tag}.sql`))
  const legacy = openDatabase(legacyFile, subset)
  try {
    legacy.sqlite.exec('ALTER TABLE audit_log ADD COLUMN school_id TEXT')
    await new SetupService(legacy.db).complete(setupInput)
    legacy.sqlite.exec('ALTER TABLE audit_log DROP COLUMN school_id')
    const id = (legacy.sqlite.prepare('SELECT id FROM school').get() as { id: string }).id
    const staged = await stageRestore(legacyFile, root, migrations, id)
    expect(staged.migrations).toBeGreaterThan(staged.sourceMigrations)
    const result = new Database(join(restoreFolder(root, staged.id), 'candidate.db'), {
      readonly: true,
    })
    try {
      expect(
        (result.pragma('table_info(student_classroom_history)') as { name: string }[]).some(
          (c) => c.name === 'cancelled_at',
        ),
      ).toBe(true)
    } finally {
      result.close()
    }
    expect(
      (legacy.sqlite.pragma('table_info(student_classroom_history)') as { name: string }[]).some(
        (c) => c.name === 'cancelled_at',
      ),
    ).toBe(false)
  } finally {
    legacy.close()
  }
})
it.each([
  'hash',
  'future',
  'view',
  'trigger',
  'foreign-key',
  'admin',
  'school',
  'password',
  'username',
  'grants',
] as const)('rejects %s tampering without publishing a candidate', async (kind) => {
  if (kind === 'hash')
    connection.sqlite.prepare("UPDATE __drizzle_migrations SET hash='unknown'").run()
  if (kind === 'future')
    connection.sqlite
      .prepare('UPDATE __drizzle_migrations SET created_at=created_at+100000000000')
      .run()
  if (kind === 'view')
    connection.sqlite.exec(
      'DROP TABLE __drizzle_migrations; CREATE VIEW __drizzle_migrations AS SELECT randomblob(1000000000) AS hash',
    )
  if (kind === 'trigger')
    connection.sqlite.exec('CREATE TRIGGER unexpected AFTER INSERT ON school BEGIN SELECT 1; END')
  if (kind === 'foreign-key') {
    connection.sqlite.pragma('foreign_keys=OFF')
    connection.sqlite.prepare("UPDATE academic_year SET school_id='missing'").run()
  }
  if (kind === 'admin') connection.sqlite.prepare('UPDATE app_user SET active=0').run()
  if (kind === 'password')
    connection.sqlite.prepare("UPDATE app_user SET password_hash='invalid'").run()
  if (kind === 'username')
    connection.sqlite.prepare("UPDATE app_user SET username='invalid username'").run()
  if (kind === 'grants')
    connection.sqlite
      .prepare("DELETE FROM role_permission WHERE permission_code='backup.restore'")
      .run()
  if (kind === 'school') schoolId = '00000000-0000-4000-8000-000000000000'
  const before = await fileDigest(join(root, 'school.db'))
  await expect(stage()).rejects.toThrow()
  expect(readdirSync(join(root, '.restore'))).toEqual([])
  expect(await fileDigest(join(root, 'school.db'))).toBe(before)
})
it('refuses a live database or a missing safety snapshot before recording intent', async () => {
  const result = await stage()
  await expect(recordRestoreIntent(root, result)).rejects.toThrow('NOT_CLOSED')
  connection.close()
  await expect(recordRestoreIntent(root, result)).rejects.toThrow()
  expect(existsSync(join(root, 'restore-journal.json'))).toBe(false)
  expect(await recoverOfflineRestore(root)).toBe('none')
})
it.each(['intent', 'moved', 'installed'] as const)(
  'recovers interruption after %s and preserves both old database and safety copy',
  async (point) => {
    const { folder } = await prepared()
    if (point !== 'intent') renameSync(join(root, 'school.db'), join(folder, 'previous.db'))
    if (point === 'installed') renameSync(join(folder, 'candidate.db'), join(root, 'school.db'))
    expect(await recoverOfflineRestore(root)).toBe('complete')
    expect(name(join(root, 'school.db'))).toBe(setupInput.school.nameTh)
    expect(name(join(folder, 'previous.db'))).toBe('ก่อนกู้คืน')
    expect(name(join(folder, 'safety.db'))).toBe('ก่อนกู้คืน')
    const current = openDatabase(join(root, 'school.db'), migrations)
    try {
      current.sqlite.prepare('UPDATE school SET name_th=?').run('งานใหม่หลังกู้คืน')
      expect(await recoverOfflineRestore(root)).toBe('complete')
      expect(name(join(root, 'school.db'))).toBe('งานใหม่หลังกู้คืน')
    } finally {
      current.close()
    }
  },
)
it.each([false, true])(
  'rolls back a damaged candidate, including after the original moved (%s)',
  async (moved) => {
    const { folder } = await prepared()
    if (moved) renameSync(join(root, 'school.db'), join(folder, 'previous.db'))
    writeFileSync(join(folder, 'candidate.db'), 'corrupt')
    expect(await recoverOfflineRestore(root)).toBe('aborted')
    expect(name(join(root, 'school.db'))).toBe('ก่อนกู้คืน')
    expect(existsSync(join(folder, 'candidate.db'))).toBe(true)
  },
)
it('rolls an installed candidate back when the safety copy is damaged, retaining rejected data', async () => {
  const { folder } = await prepared()
  renameSync(join(root, 'school.db'), join(folder, 'previous.db'))
  renameSync(join(folder, 'candidate.db'), join(root, 'school.db'))
  writeFileSync(join(folder, 'safety.db'), 'damaged')
  expect(await recoverOfflineRestore(root)).toBe('aborted')
  expect(name(join(root, 'school.db'))).toBe('ก่อนกู้คืน')
  expect(name(join(folder, 'rejected.db'))).toBe(setupInput.school.nameTh)
  renameSync(join(root, 'school.db'), join(folder, 'later.db'))
  await expect(recoverOfflineRestore(root)).rejects.toThrow('CURRENT_DATABASE_MISSING')
})
it('fails closed on unexpected live bytes, sidecars and invalid journals', async () => {
  await prepared()
  const before = await fileDigest(join(root, 'school.db'))
  writeFileSync(join(root, 'school.db-wal'), 'retain')
  await expect(recoverOfflineRestore(root)).rejects.toThrow('NOT_CLOSED')
  expect(await fileDigest(join(root, 'school.db'))).toBe(before)
  rmSync(join(root, 'school.db-wal'))
  writeFileSync(join(root, 'school.db'), 'unexpected bytes')
  await expect(recoverOfflineRestore(root)).rejects.toThrow('STATE_CONFLICT')
  expect(readFileSync(join(root, 'school.db'), 'utf8')).toBe('unexpected bytes')
  writeFileSync(join(root, 'restore-journal.json'), '{invalid')
  await expect(recoverOfflineRestore(root)).rejects.toThrow()
  expect(() => restoreFolder(root, '../outside')).toThrow()
})
