import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { openDatabase } from '../src/main/database/database'
import { SetupService } from '../src/main/services/setup.service'
import { SystemRepository } from '../src/main/repositories/system.repository'
import { AuthRepository } from '../src/main/repositories/auth.repository'
import { AuthService } from '../src/main/services/auth.service'
import { appUser } from '../src/main/database/schema/auth'
import { school } from '../src/main/database/schema/school'
import { hashPassword, verifyPassword } from '../src/main/utils/password'
import type { SetupInput } from '../src/shared/schemas/setup'

export const setupInput: SetupInput = {
  school: { code: 'TEST', nameTh: 'โรงเรียนทดสอบ', nameEn: '', address: '', phone: '', email: '' },
  academicYear: { name: '2569', startDate: '2026-05-01', endDate: '2027-04-30' },
  semester: { name: 'ภาคเรียนที่ 1', termNo: 1, startDate: '2026-05-01', endDate: '2026-10-31' },
  admin: { username: 'admin', password: 'a secure test password' },
}
let folder: string, connection: ReturnType<typeof openDatabase>
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'school-test-'))
  connection = openDatabase(join(folder, 'school.db'), resolve('src/main/database/migrations'))
})
afterEach(() => {
  if (connection.sqlite.open) connection.close()
  rmSync(folder, { recursive: true, force: true })
})

describe('migrations and setup', () => {
  it('applies required pragmas and migrations idempotently', () => {
    expect(connection.sqlite.pragma('foreign_keys', { simple: true })).toBe(1)
    expect(connection.sqlite.pragma('journal_mode', { simple: true })).toBe('wal')
    expect(connection.sqlite.pragma('busy_timeout', { simple: true })).toBe(5000)
    expect(connection.sqlite.pragma('synchronous', { simple: true })).toBe(1)
    connection.close()
    connection = openDatabase(join(folder, 'school.db'), resolve('src/main/database/migrations'))
    expect(new SystemRepository(connection.db).isInitialized()).toBe(false)
  })
  it('creates setup atomically, refuses repeated setup and persists after reopen', async () => {
    await new SetupService(connection.db).complete(setupInput)
    expect(new SystemRepository(connection.db).isInitialized()).toBe(true)
    expect(connection.sqlite.pragma('foreign_key_check')).toEqual([])
    const user = connection.db.select().from(appUser).get()
    expect(user?.passwordHash).not.toContain(setupInput.admin.password)
    await expect(new SetupService(connection.db).complete(setupInput)).rejects.toMatchObject({
      code: 'CONFLICT',
    })
    connection.close()
    connection = openDatabase(join(folder, 'school.db'), resolve('src/main/database/migrations'))
    expect(new SystemRepository(connection.db).context().schoolName).toBe('โรงเรียนทดสอบ')
  })
  it('rejects semester outside its year with no partial school', async () => {
    await expect(
      new SetupService(connection.db).complete({
        ...setupInput,
        semester: { ...setupInput.semester, endDate: '2028-01-01' },
      }),
    ).rejects.toThrow()
    expect(connection.db.select().from(school).all()).toHaveLength(0)
  })
  it('rolls back all setup writes when a late insert fails', async () => {
    connection.sqlite.exec(
      "CREATE TRIGGER reject_audit BEFORE INSERT ON audit_log BEGIN SELECT RAISE(ABORT, 'test failure'); END",
    )
    await expect(new SetupService(connection.db).complete(setupInput)).rejects.toThrow()
    expect(connection.db.select().from(school).all()).toEqual([])
    expect(connection.db.select().from(appUser).all()).toEqual([])
  })
})
describe('authentication', () => {
  it('salts hashes and safely rejects incorrect/malformed hashes', async () => {
    const hash = await hashPassword('correct horse battery staple')
    expect(await verifyPassword('correct horse battery staple', hash)).toBe(true)
    expect(await verifyPassword('incorrect password', hash)).toBe(false)
    expect(await verifyPassword('anything', 'malformed')).toBe(false)
    expect(await hashPassword('correct horse battery staple')).not.toBe(hash)
  })
  it('enforces session ownership, permissions, logout and timeout', async () => {
    await new SetupService(connection.db).complete(setupInput)
    let now = 1000
    const auth = new AuthService(new AuthRepository(connection.db), () => now)
    expect(() => auth.authorize(1, 'settings.manage')).toThrow()
    await auth.login(1, { username: 'ADMIN', password: setupInput.admin.password })
    expect(auth.authorize(1, 'settings.manage').scopes).toContain('school')
    expect(auth.current(2)).toBeNull()
    now += 31 * 60_000
    expect(auth.current(1)).toBeNull()
    await auth.login(1, setupInput.admin)
    auth.logout(1)
    expect(auth.current(1)).toBeNull()
  })
  it('returns generic failure and throttles repeated login', async () => {
    await new SetupService(connection.db).complete(setupInput)
    const auth = new AuthService(new AuthRepository(connection.db))
    await expect(auth.login(1, { username: 'missing', password: 'wrong' })).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    })
    await expect(auth.login(1, setupInput.admin)).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })
})
