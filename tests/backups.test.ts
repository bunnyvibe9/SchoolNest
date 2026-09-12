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
import { createSnapshot, verifySnapshot, localSnapshotFiles } from '../src/main/database/backup'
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
it('persists automatic policy through restart, keeps manual backup available and resumes daily work', async () => {
  const previous = service.status(1).policy
  const off = service.savePolicy(1, {
    enabled: false,
    expectedUpdatedAt: previous.updatedAt,
    confirmed: true,
  })
  expect(off.updatedAt! > previous.updatedAt!).toBe(true)
  expect(() =>
    service.savePolicy(1, {
      enabled: true,
      expectedUpdatedAt: previous.updatedAt,
      confirmed: true,
    }),
  ).toThrow()
  connection.close()
  connection = openDatabase(join(folder, 'school.db'), resolve('src/main/database/migrations'))
  auth = new AuthService(new AuthRepository(connection.db))
  await auth.login(1, setupInput.admin)
  service = new BackupService(connection.db, connection.sqlite, auth, backups, vi.fn())
  expect(service.status(1).policy).toEqual(off)
  await service.daily()
  expect(service.status(1).total).toBe(0)
  expect((await service.manual(1)).kind).toBe('manual')
  service.savePolicy(1, { enabled: true, expectedUpdatedAt: off.updatedAt, confirmed: true })
  await service.daily()
  expect(
    service
      .status(1)
      .files.map((file) => file.kind)
      .sort(),
  ).toEqual(['automatic', 'manual'])
  expect(
    connection.sqlite
      .prepare("SELECT count(*) AS n FROM audit_log WHERE action='backup.policy.update'")
      .get(),
  ).toEqual({ n: 2 })
})
it('blocks policy changes during backup and rolls policy/version back on audit failure', async () => {
  const previous = service.status(1).policy
  const input = { enabled: false, expectedUpdatedAt: previous.updatedAt, confirmed: true as const }
  const job = service.manual(1)
  expect(() => service.savePolicy(1, input)).toThrow()
  await job
  connection.sqlite.exec(
    "CREATE TRIGGER reject_policy BEFORE INSERT ON audit_log WHEN NEW.action='backup.policy.update' BEGIN SELECT RAISE(ABORT, 'test'); END",
  )
  expect(() => service.savePolicy(1, input)).toThrow()
  expect(service.status(1).policy).toEqual(previous)
})
it('requires school-wide backup and settings grants, strict confirmation and known fields', () => {
  const input = {
    enabled: false,
    expectedUpdatedAt: service.status(1).policy.updatedAt,
    confirmed: true as const,
  }
  expect(() => service.savePolicy(999, input)).toThrow()
  expect(() => service.savePolicy(1, { ...input, confirmed: false } as never)).toThrow()
  expect(() => service.savePolicy(1, { ...input, keepCount: 1 } as never)).toThrow()
  connection.sqlite
    .prepare("UPDATE role_permission SET scope='assigned' WHERE permission_code='settings.manage'")
    .run()
  expect(service.status(1).canManagePolicy).toBe(false)
  expect(() => service.savePolicy(1, input)).toThrow()
  connection.sqlite
    .prepare("UPDATE role_permission SET scope='school' WHERE permission_code='settings.manage'")
    .run()
  connection.sqlite
    .prepare("DELETE FROM role_permission WHERE permission_code='backup.create'")
    .run()
  expect(() => service.savePolicy(1, input)).toThrow()
})
it('defaults missing or malformed flags to enabled and allows an audited repair', async () => {
  connection.sqlite
    .prepare("UPDATE app_setting SET value='BROKEN' WHERE key='backup.enabled'")
    .run()
  const invalid = service.status(1).policy
  expect(invalid).toMatchObject({ enabled: true, invalid: true })
  await service.daily()
  expect(service.status(1).total).toBe(1)
  expect(
    service.savePolicy(1, { enabled: true, expectedUpdatedAt: invalid.updatedAt, confirmed: true })
      .invalid,
  ).toBe(false)
  connection.sqlite.prepare("DELETE FROM app_setting WHERE key='backup.enabled'").run()
  expect(service.status(1).policy).toEqual({ enabled: true, invalid: false, updatedAt: null })
  expect(
    service.savePolicy(1, { enabled: false, expectedUpdatedAt: null, confirmed: true }).enabled,
  ).toBe(false)
})
it('applies policy on timer ticks and never prunes while automatic backup is disabled', async () => {
  const now = new Date()
  // Reinstall: the fixture already installed Date-only timers.
  vi.useRealTimers()
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
  vi.setSystemTime(now)
  let policy = service.status(1).policy
  policy = service.savePolicy(1, {
    enabled: false,
    expectedUpdatedAt: policy.updatedAt,
    confirmed: true,
  })
  service.start()
  await vi.advanceTimersByTimeAsync(60_000)
  expect(service.status(1).total).toBe(0)
  policy = service.savePolicy(1, {
    enabled: true,
    expectedUpdatedAt: policy.updatedAt,
    confirmed: true,
  })
  await vi.advanceTimersByTimeAsync(60_000)
  await service.whenIdle()
  expect(service.status(1).total).toBe(1)
  service.savePolicy(1, { enabled: false, expectedUpdatedAt: policy.updatedAt, confirmed: true })
  for (let i = 0; i < 35; i++)
    writeFileSync(join(backups, `auto-2020-01-01-${1700000000000 + i}-${randomUUID()}.db`), '')
  await vi.advanceTimersByTimeAsync(60_000)
  expect(service.status(1).total).toBe(36)
  service.stop()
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

function signal() {
  let done!: () => void
  const ready = new Promise<void>((resolve) => {
    done = resolve
  })
  return { ready, done }
}
it('keeps finalization busy through exit and reauthorizes before publishing', async () => {
  const entered = signal(),
    release = signal()
  service = new BackupService(connection.db, connection.sqlite, auth, backups, vi.fn(), {
    ...localSnapshotFiles,
    async finalize(file, schoolId) {
      await localSnapshotFiles.finalize(file, schoolId)
      entered.done()
      await release.ready
    },
  })
  const pending = service.manual(1)
  const rejected = expect(pending).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
  await entered.ready
  let idle = false
  const waiting = service.whenIdle().then(() => {
    idle = true
  })
  await Promise.resolve()
  expect(idle).toBe(false)
  expect(service.busy).toBe(true)
  auth.logout(1)
  release.done()
  await rejected
  await waiting
  expect(service.busy).toBe(false)
  expect(readdirSync(backups)).toEqual([])
  expect(
    connection.sqlite
      .prepare("SELECT count(*) AS n FROM audit_log WHERE action='backup.request'")
      .get(),
  ).toEqual({ n: 0 })
})
it('tracks daily verification in busy/idle, blocks overlap and awaits it after stop', async () => {
  await service.daily()
  const entered = signal(),
    release = signal()
  const verify = vi.fn(async (file: string, schoolId?: string) => {
    entered.done()
    await release.ready
    await localSnapshotFiles.verify(file, schoolId)
  })
  service = new BackupService(connection.db, connection.sqlite, auth, backups, vi.fn(), {
    ...localSnapshotFiles,
    verify,
  })
  const pending = service.daily()
  await entered.ready
  expect(service.busy).toBe(true)
  await expect(service.manual(1)).rejects.toMatchObject({ code: 'CONFLICT' })
  expect(() =>
    service.savePolicy(1, {
      enabled: false,
      expectedUpdatedAt: service.status(1).policy.updatedAt,
      confirmed: true,
    }),
  ).toThrow()
  await service.daily()
  expect(verify).toHaveBeenCalledTimes(1)
  service.stop()
  let idle = false
  const waiting = service.whenIdle().then(() => {
    idle = true
  })
  await Promise.resolve()
  expect(idle).toBe(false)
  release.done()
  await pending
  await waiting
  expect(service.status(1)).toMatchObject({ busy: false, total: 1, automaticError: false })
})
it('does not treat helper failure as corruption or publish/prune after it', async () => {
  await service.daily()
  const existing = readdirSync(backups)
  const finalize = vi.fn(localSnapshotFiles.finalize)
  service = new BackupService(connection.db, connection.sqlite, auth, backups, vi.fn(), {
    finalize,
    async verify() {
      throw Object.assign(Error('RESTORE_WORKER_EXIT'), { code: 'RESTORE_WORKER_EXIT' })
    },
  })
  await expect(service.daily()).rejects.toHaveProperty('code', 'RESTORE_WORKER_EXIT')
  await service.whenIdle()
  expect(service.status(1)).toMatchObject({ busy: false, total: 1, automaticError: true })
  expect(finalize).not.toHaveBeenCalled()
  expect(readdirSync(backups)).toEqual(existing)
})
