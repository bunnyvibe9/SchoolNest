import { afterEach, beforeEach, expect, it, vi } from 'vitest'
const fault = vi.hoisted(() => ({ readyWrite: false }))
vi.mock('node:fs', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs')>()
  return {
    ...fs,
    writeFileSync: (...args: Parameters<typeof fs.writeFileSync>) => {
      if (
        fault.readyWrite &&
        String(args[0]).endsWith('disaster-recovery.json') &&
        String(args[1]).includes('"state":"ready"')
      )
        throw Object.assign(Error('EIO'), { code: 'EIO' })
      return fs.writeFileSync(...args)
    },
  }
})
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
  existsSync,
  copyFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import Database from 'better-sqlite3'
import { openDatabase } from '../src/main/database/database'
import { finalizeSnapshot, verifySnapshot } from '../src/main/database/backup'
import { fileDigest } from '../src/main/database/restore-stage'
import {
  prepareDisasterRecovery,
  assertDisasterRecoveryReady,
} from '../src/main/database/disaster-recovery'
import { SetupService } from '../src/main/services/setup.service'
import { setupInput } from './fixtures'
let root: string, source: string, destination: string, schoolId: string, sha256: string
const migrations = resolve('src/main/database/migrations')
beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'school-disaster-'))
  source = join(root, 'backup.db')
  destination = join(root, 'new-profile')
  const db = openDatabase(source, migrations)
  try {
    await new SetupService(db.db).complete(setupInput)
    schoolId = (db.sqlite.prepare('SELECT id FROM school').get() as { id: string }).id
  } finally {
    db.close()
  }
  finalizeSnapshot(source, schoolId)
  sha256 = await fileDigest(source)
})
afterEach(() => {
  fault.readyWrite = false
  rmSync(root, { recursive: true, force: true })
})
const prepare = (overrides = {}) =>
  prepareDisasterRecovery(
    { source, destination, schoolId, sha256, credentials: setupInput.admin, ...overrides },
    migrations,
  )
it('prepares a cold-start profile without touching source or unrelated corrupt primary/sidecars', async () => {
  const old = join(root, 'old')
  mkdirSync(old)
  for (const name of ['school.db', 'school.db-wal', 'school.db-shm', 'restore-journal.json'])
    writeFileSync(join(old, name), `broken-${name}`)
  const result = await prepare()
  expect(result.state).toBe('ready')
  assertDisasterRecoveryReady(destination)
  expect(await fileDigest(source)).toBe(sha256)
  expect(await fileDigest(join(destination, 'school.db'))).toBe(result.installedSha256)
  verifySnapshot(join(destination, 'school.db'), schoolId)
  for (const name of ['school.db', 'school.db-wal', 'school.db-shm', 'restore-journal.json'])
    expect(readFileSync(join(old, name), 'utf8')).toBe(`broken-${name}`)
  expect(existsSync(join(destination, '.recovery-work'))).toBe(false)
  const db = openDatabase(join(destination, 'school.db'), migrations)
  try {
    expect(
      db.sqlite
        .prepare("SELECT count(*) AS n FROM audit_log WHERE action='recovery.prepared'")
        .get(),
    ).toEqual({ n: 1 })
    db.sqlite.prepare('UPDATE school SET name_th=?').run('normal subsequent write')
  } finally {
    db.close()
  }
  // Historical digest is not a live hash gate after ordinary application writes.
  assertDisasterRecoveryReady(destination)
})
it('refuses an existing empty target and a bad expected digest without changing them', async () => {
  await expect(prepare({ sha256: '0'.repeat(64) })).rejects.toHaveProperty(
    'code',
    'RECOVERY_SOURCE_CHANGED',
  )
  expect(existsSync(destination)).toBe(false)
  mkdirSync(destination)
  await expect(prepare()).rejects.toHaveProperty('code', 'EEXIST')
  expect(existsSync(join(destination, 'disaster-recovery.json'))).toBe(false)
})
it.each(['wrong-password', 'wrong-school', 'no-permission', 'schema'])(
  'fails closed for %s and preserves source',
  async (mode) => {
    let credentials = setupInput.admin
    if (mode === 'wrong-password') credentials = { ...credentials, password: 'wrong password' }
    if (mode === 'schema' || mode === 'no-permission') {
      const db = new Database(source)
      try {
        if (mode === 'schema') db.exec('CREATE VIEW hostile AS SELECT randomblob(1000000000)')
        else
          db.prepare(
            "INSERT INTO app_user (id,school_id,username,password_hash,active,created_at,updated_at) SELECT ?,school_id,'restricted',password_hash,1,created_at,updated_at FROM app_user LIMIT 1",
          ).run(randomUUID())
      } finally {
        db.close()
      }
      sha256 = await fileDigest(source)
      if (mode === 'no-permission') credentials = { ...credentials, username: 'restricted' }
    }
    await expect(
      prepare({ credentials, schoolId: mode === 'wrong-school' ? randomUUID() : schoolId }),
    ).rejects.toThrow()
    expect(await fileDigest(source)).toBe(sha256)
    expect(existsSync(join(destination, 'school.db'))).toBe(false)
    expect(() => assertDisasterRecoveryReady(destination)).toThrow('DISASTER_RECOVERY_INCOMPLETE')
  },
)
it('refuses WAL sources/sidecars and malformed or interrupted output markers', async () => {
  writeFileSync(source + '-wal', 'preserve')
  await expect(prepare()).rejects.toHaveProperty('code', 'RECOVERY_SOURCE_HAS_SIDECARS')
  expect(readFileSync(source + '-wal', 'utf8')).toBe('preserve')
  rmSync(source + '-wal')
  const db = new Database(source)
  db.pragma('journal_mode=WAL')
  db.close()
  await expect(prepare()).rejects.toHaveProperty('code', 'RECOVERY_SOURCE_NOT_STANDALONE')
  mkdirSync(destination)
  writeFileSync(join(destination, 'disaster-recovery.json'), '{broken')
  expect(() => assertDisasterRecoveryReady(destination)).toThrow('DISASTER_RECOVERY_INCOMPLETE')
})
it('upgrades an actual older schema in private storage only', async () => {
  const subset = join(root, 'migrations'),
    legacyFile = join(root, 'legacy.db')
  mkdirSync(join(subset, 'meta'), { recursive: true })
  const journal = JSON.parse(readFileSync(join(migrations, 'meta/_journal.json'), 'utf8')) as {
    entries: { tag: string }[]
  }
  journal.entries = journal.entries.filter((entry) => entry.tag < '0015')
  writeFileSync(join(subset, 'meta/_journal.json'), JSON.stringify(journal))
  for (const entry of journal.entries)
    copyFileSync(join(migrations, `${entry.tag}.sql`), join(subset, `${entry.tag}.sql`))
  const db = openDatabase(legacyFile, subset)
  try {
    db.sqlite.exec('ALTER TABLE audit_log ADD COLUMN school_id TEXT')
    await new SetupService(db.db).complete(setupInput)
    db.sqlite.exec('ALTER TABLE audit_log DROP COLUMN school_id')
    schoolId = (db.sqlite.prepare('SELECT id FROM school').get() as { id: string }).id
  } finally {
    db.close()
  }
  finalizeSnapshot(legacyFile, schoolId)
  const before = await fileDigest(legacyFile)
  const result = await prepare({ source: legacyFile, sha256: before })
  expect(result.sourceMigrations).toBeLessThan(result.migrations)
  expect(await fileDigest(legacyFile)).toBe(before)
})
it('retains an incomplete marker if final report writing fails after database publication', async () => {
  fault.readyWrite = true
  await expect(prepare()).rejects.toHaveProperty('code', 'EIO')
  expect(existsSync(join(destination, 'school.db'))).toBe(true)
  expect(() => assertDisasterRecoveryReady(destination)).toThrow('DISASTER_RECOVERY_INCOMPLETE')
  expect(await fileDigest(source)).toBe(sha256)
})
it('allows missing-primary journal replay but refuses to seed a missing recovered database', async () => {
  await prepare()
  rmSync(join(destination, 'school.db'))
  expect(() => assertDisasterRecoveryReady(destination, false)).not.toThrow()
  expect(() => assertDisasterRecoveryReady(destination)).toThrow('DISASTER_RECOVERY_INCOMPLETE')
})
