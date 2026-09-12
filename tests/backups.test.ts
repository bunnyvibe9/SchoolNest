import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import Database from 'better-sqlite3'
import { openDatabase } from '../src/main/database/database'
import { createSnapshot, verifySnapshot } from '../src/main/database/backup'
import { BackupService } from '../src/main/services/backup.service'
import { SetupService } from '../src/main/services/setup.service'
import { AuthService } from '../src/main/services/auth.service'
import { AuthRepository } from '../src/main/repositories/auth.repository'
import { AuditRepository } from '../src/main/repositories/audit.repository'
import { RoleService } from '../src/main/services/role.service'
import { UserService } from '../src/main/services/user.service'
import { setupInput } from './fixtures'
import type { Scope } from '../src/shared/permissions'
let folder: string,
  backups: string,
  connection: ReturnType<typeof openDatabase>,
  auth: AuthService,
  service: BackupService
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-06-15T05:00:00Z'))
  folder = mkdtempSync(join(tmpdir(), 'school-backup-'))
  backups = join(folder, 'backups')
  connection = openDatabase(join(folder, 'school.db'), resolve('src/main/database/migrations'))
  await new SetupService(connection.db).complete(setupInput)
  auth = new AuthService(new AuthRepository(connection.db))
  await auth.login(1, setupInput.admin)
  service = new BackupService(connection.db, connection.sqlite, auth, backups, vi.fn())
})
afterEach(async () => {
  service.stop()
  await service.whenIdle()
  connection.close()
  rmSync(folder, { recursive: true, force: true })
  vi.restoreAllMocks()
  vi.useRealTimers()
})
it('creates an independently readable single-file snapshot containing live WAL writes', async () => {
  connection.sqlite.prepare('UPDATE school SET name_th=?').run('ข้อมูลใน WAL')
  expect(statSync(join(folder, 'school.db-wal')).size).toBeGreaterThan(0)
  const file = await service.manual(1),
    path = join(backups, file.fileName)
  verifySnapshot(path)
  const snapshot = new Database(path, { readonly: true, fileMustExist: true })
  expect(snapshot.prepare('SELECT name_th FROM school').get()).toEqual({ name_th: 'ข้อมูลใน WAL' })
  expect(snapshot.pragma('journal_mode', { simple: true })).toBe('delete')
  snapshot.close()
  expect(readdirSync(backups)).toEqual([file.fileName])
  if (process.platform !== 'win32') expect(statSync(path).mode & 0o777).toBe(0o600)
  expect(service.status(1)).toMatchObject({ busy: false, total: 1, files: [{ kind: 'manual' }] })
  expect(
    connection.sqlite.prepare("SELECT new_data FROM audit_log WHERE action='backup.request'").get(),
  ).toEqual({ new_data: JSON.stringify({ kind: 'manual', fileName: file.fileName }) })
})
it('never overwrites a destination and cleans unpublished files after validation or audit failure', async () => {
  const existing = join(folder, 'existing.db')
  writeFileSync(existing, 'keep')
  await expect(createSnapshot(connection.sqlite, existing)).rejects.toThrow('DESTINATION_EXISTS')
  vi.spyOn(AuditRepository.prototype, 'append').mockImplementation(() => {
    throw Error('audit unavailable')
  })
  await expect(service.manual(1)).rejects.toThrow('audit unavailable')
  expect(readdirSync(backups)).toEqual([])
  expect(connection.sqlite.prepare('SELECT name_th FROM school').get()).toEqual({
    name_th: setupInput.school.nameTh,
  })
  connection.sqlite.pragma('foreign_keys=OFF')
  connection.sqlite.prepare("UPDATE academic_year SET school_id='missing'").run()
  await expect(createSnapshot(connection.sqlite, join(backups, 'invalid.db'))).rejects.toThrow(
    'INTEGRITY',
  )
  expect(readdirSync(backups)).toEqual([])
})
it('rejects concurrent requests and revoked sessions while allowing shutdown to await the job', async () => {
  const original = connection.sqlite.backup.bind(connection.sqlite)
  vi.spyOn(connection.sqlite, 'backup').mockImplementation(async (...args) => {
    const result = await original(...args)
    auth.logout(1)
    return result
  })
  const pending = service.manual(1)
  expect(service.busy).toBe(true)
  await expect(service.manual(1)).rejects.toThrow('กำลังสำรอง')
  await expect(pending).rejects.toThrow('เข้าสู่ระบบ')
  await service.whenIdle()
  expect(service.busy).toBe(false)
  expect(readdirSync(backups)).toEqual([])
})
it('catches up once per Bangkok day, survives restart and replaces corrupt daily files', async () => {
  await service.daily()
  expect(service.status(1).files).toHaveLength(1)
  await service.daily()
  expect(service.status(1).files).toHaveLength(1)
  const first = service.status(1).files[0]!
  expect(first.fileName).toMatch(/^auto-2026-06-15-/)
  service = new BackupService(connection.db, connection.sqlite, auth, backups, vi.fn())
  await service.daily()
  expect(service.status(1).files).toHaveLength(1)
  writeFileSync(join(backups, first.fileName), 'corrupt')
  service = new BackupService(connection.db, connection.sqlite, auth, backups, vi.fn())
  await service.daily()
  expect(service.status(1).files).toHaveLength(2)
  vi.setSystemTime(new Date('2026-06-15T17:01:00Z'))
  await service.daily()
  await auth.login(1, setupInput.admin)
  expect(service.status(1).files[0]?.fileName).toMatch(/^auto-2026-06-16-/)
  expect(service.status(1).files).toHaveLength(3)
})
it('retains thirty automatic files without removing manual, migration, unknown or pending files', async () => {
  const manual = await service.manual(1)
  const migration = `pre-migration-1700000000000-${randomUUID()}.db`
  copyFileSync(join(backups, manual.fileName), join(backups, migration))
  writeFileSync(join(backups, 'notes.txt'), 'retain')
  writeFileSync(join(backups, '.pending.tmp'), 'retain')
  for (let n = 0; n < 32; n++)
    copyFileSync(
      join(backups, manual.fileName),
      join(backups, `auto-2026-05-01-${1700000000000 + n}-${randomUUID()}.db`),
    )
  await service.daily()
  const state = service.status(1)
  expect(state.files.filter((f) => f.kind === 'automatic')).toHaveLength(30)
  expect(existsSync(join(backups, manual.fileName))).toBe(true)
  expect(existsSync(join(backups, migration))).toBe(true)
  expect(existsSync(join(backups, 'notes.txt'))).toBe(true)
  expect(existsSync(join(backups, '.pending.tmp'))).toBe(true)
  expect(state.retentionError).toBe(false)
  vi.setSystemTime(new Date('2000-01-01T00:00:00Z'))
  await service.daily()
  expect(service.status(1).files.filter((f) => f.kind === 'automatic')).toHaveLength(30)
  expect(service.status(1).files.some((f) => f.fileName.startsWith('auto-2000-01-01-'))).toBe(true)
  await service.daily()
  expect(service.status(1).total).toBe(32)
})
it('reports automatic failures and retries without deleting existing backups', async () => {
  const preserved = await service.manual(1)
  const spy = vi.spyOn(AuditRepository.prototype, 'append').mockImplementation(() => {
    throw Error('audit failed')
  })
  await expect(service.daily()).rejects.toThrow('audit failed')
  expect(service.status(1)).toMatchObject({ automaticError: true, total: 1 })
  spy.mockRestore()
  await service.daily()
  expect(service.status(1)).toMatchObject({ automaticError: false, total: 2 })
  expect(
    connection.sqlite
      .prepare(
        "SELECT user_id, action FROM audit_log WHERE action='backup.request' AND user_id IS NULL",
      )
      .get(),
  ).toEqual({ user_id: null, action: 'backup.request' })
  expect(existsSync(join(backups, preserved.fileName))).toBe(true)
})
it('does not back up incomplete setup and refuses multi-school publication', async () => {
  connection.sqlite
    .prepare("UPDATE app_setting SET value='false' WHERE key='setup.completed'")
    .run()
  await service.daily()
  expect(existsSync(backups)).toBe(false)
  connection.sqlite.prepare("UPDATE app_setting SET value='true' WHERE key='setup.completed'").run()
  const now = new Date().toISOString()
  connection.sqlite
    .prepare('INSERT INTO school(id,code,name_th,created_at,updated_at) VALUES(?,?,?,?,?)')
    .run(randomUUID(), 'OTHER', 'Other', now, now)
  expect(() => service.manual(1)).toThrow('โรงเรียนเดียว')
  await expect(
    createSnapshot(connection.sqlite, join(backups, 'wrong-school.db'), () => {}, 'foreign'),
  ).rejects.toThrow('SCHOOL_MISMATCH')
  expect(readdirSync(backups)).toEqual([])
})
it.each([undefined, 'assigned', 'own'] as (Scope | undefined)[])(
  'requires school-level backup permission (%s)',
  async (scope) => {
    const roles = new RoleService(connection.db, auth)
    roles.save(1, {
      code: 'backup_test',
      name: 'Backup test',
      grants: scope ? [{ code: 'backup.create', scope }] : [],
    })
    await new UserService(connection.db, auth).create(1, {
      username: 'backup.test',
      password: 'backup test password',
      email: '',
      roleIds: [roles.list(1).find((r) => r.code === 'backup_test')!.id],
    })
    await auth.login(2, { username: 'backup.test', password: 'backup test password' })
    expect(() => service.manual(2)).toThrow()
    expect(() => service.status(2)).toThrow()
    expect(() => service.directory(2)).toThrow()
    expect(() => service.manual(99)).toThrow()
    expect(existsSync(backups)).toBe(false)
  },
)
