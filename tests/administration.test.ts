import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { openDatabase } from '../src/main/database/database'
import { SetupService } from '../src/main/services/setup.service'
import { AuthService } from '../src/main/services/auth.service'
import { UserService } from '../src/main/services/user.service'
import { RoleService } from '../src/main/services/role.service'
import { AppearanceService } from '../src/main/services/appearance.service'
import { SchoolService } from '../src/main/services/school.service'
import { AuthRepository } from '../src/main/repositories/auth.repository'
import { UserRepository } from '../src/main/repositories/user.repository'
import { auditLog } from '../src/main/database/schema/auth'
import { setupInput } from './fixtures'

let folder: string,
  connection: ReturnType<typeof openDatabase>,
  auth: AuthService,
  users: UserService,
  roles: RoleService,
  schools: SchoolService
beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'school-admin-'))
  connection = openDatabase(join(folder, 'school.db'), resolve('src/main/database/migrations'))
  await new SetupService(connection.db).complete(setupInput)
  auth = new AuthService(new AuthRepository(connection.db))
  await auth.login(1, setupInput.admin)
  users = new UserService(connection.db, auth)
  roles = new RoleService(connection.db, auth)
  schools = new SchoolService(connection.db, auth)
})
afterEach(() => {
  connection.close()
  rmSync(folder, { recursive: true, force: true })
})

it('persists appearance per account without management grants and denies cross-account/stale writes', async () => {
  let preferences = new AppearanceService(connection.db, auth)
  const owner = { userId: auth.requireUser(1).id }
  expect(preferences.get(1, owner)).toEqual({ theme: null, updatedAt: null })
  const dark = preferences.save(1, { ...owner, theme: 'dark', expectedUpdatedAt: null })
  expect(() => preferences.save(1, { ...owner, theme: 'light', expectedUpdatedAt: null })).toThrow()
  await users.create(1, {
    username: 'theme.user',
    email: '',
    password: 'another secure password',
    roleIds: [],
  })
  const other = await auth.login(2, { username: 'theme.user', password: 'another secure password' })
  expect(other.permissions).toEqual([])
  expect(preferences.get(2, { userId: other.id }).theme).toBeNull()
  preferences.save(2, { userId: other.id, theme: 'system', expectedUpdatedAt: null })
  expect(() => preferences.get(2, owner)).toThrow()
  expect(() =>
    preferences.save(2, { ...owner, theme: 'light', expectedUpdatedAt: dark.updatedAt }),
  ).toThrow()
  expect(preferences.get(1, owner)).toEqual(dark)
  connection.close()
  connection = openDatabase(join(folder, 'school.db'), resolve('src/main/database/migrations'))
  auth = new AuthService(new AuthRepository(connection.db))
  await auth.login(1, setupInput.admin)
  preferences = new AppearanceService(connection.db, auth)
  expect(preferences.get(1, owner)).toEqual(dark)
})
it('validates appearance writes, rolls back on audit failure and rejects logged-out sessions', () => {
  const preferences = new AppearanceService(connection.db, auth),
    owner = { userId: auth.requireUser(1).id }
  expect(() =>
    preferences.save(1, { ...owner, theme: 'automatic', expectedUpdatedAt: null } as never),
  ).toThrow()
  expect(() =>
    preferences.save(1, {
      ...owner,
      theme: 'dark',
      expectedUpdatedAt: null,
      key: 'backup.enabled',
    } as never),
  ).toThrow()
  const previous = preferences.save(1, { ...owner, theme: 'dark', expectedUpdatedAt: null })
  connection.sqlite.exec(
    "CREATE TRIGGER reject_appearance BEFORE INSERT ON audit_log WHEN NEW.action='appearance.update' BEGIN SELECT RAISE(ABORT, 'test'); END",
  )
  expect(() =>
    preferences.save(1, { ...owner, theme: 'light', expectedUpdatedAt: previous.updatedAt }),
  ).toThrow()
  expect(preferences.get(1, owner)).toEqual(previous)
  auth.logout(1)
  expect(() => preferences.get(1, owner)).toThrow()
  expect(() =>
    preferences.save(1, { ...owner, theme: 'system', expectedUpdatedAt: previous.updatedAt }),
  ).toThrow()
})
it('updates school and audit together, rejects stale writes and unauthenticated reads', () => {
  expect(() => schools.get(999)).toThrow()
  const previous = schools.get(1)
  const input = {
    ...setupInput.school,
    nameTh: 'โรงเรียนชื่อใหม่',
    expectedUpdatedAt: previous.updatedAt,
  }
  expect(schools.update(1, input).nameTh).toBe(input.nameTh)
  expect(() => schools.update(1, input)).toThrow()
  expect(connection.db.select().from(auditLog).all()).toHaveLength(2)
})
it('advances school versions under a frozen/backward clock and audits contact changes', () => {
  const previous = schools.get(1)
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(new Date(previous.updatedAt))
    const first = schools.update(1, {
      ...setupInput.school,
      phone: ' 020000000 ',
      expectedUpdatedAt: previous.updatedAt,
    })
    expect(first.updatedAt > previous.updatedAt).toBe(true)
    expect(first.phone).toBe('020000000')
    vi.setSystemTime(new Date(Date.parse(previous.updatedAt) - 86400000))
    const second = schools.update(1, {
      ...setupInput.school,
      email: 'office@example.test',
      expectedUpdatedAt: first.updatedAt,
    })
    expect(second.updatedAt > first.updatedAt).toBe(true)
    expect(() =>
      schools.update(1, { ...setupInput.school, expectedUpdatedAt: first.updatedAt }),
    ).toThrow()
    const events = connection.db.select().from(auditLog).all()
    expect(events).toHaveLength(3)
    const change = events.find((row) => row.newData?.includes('office@example.test'))!
    expect(JSON.parse(change.oldData!)).toMatchObject({ phone: first.phone, email: first.email })
    expect(JSON.parse(change.newData!)).toMatchObject({
      email: second.email,
      phone: setupInput.school.phone,
    })
  } finally {
    vi.useRealTimers()
  }
})
it('rolls back school fields and version on audit failure and rejects unsupported settings', () => {
  const previous = schools.get(1)
  const input = {
    ...setupInput.school,
    address: 'ที่อยู่ใหม่',
    expectedUpdatedAt: previous.updatedAt,
  }
  expect(() => schools.update(1, { ...input, timezone: 'UTC' } as never)).toThrow()
  connection.sqlite.exec(
    "CREATE TRIGGER reject_school_audit BEFORE INSERT ON audit_log WHEN NEW.action = 'settings.update' BEGIN SELECT RAISE(ABORT, 'test'); END",
  )
  expect(() => schools.update(1, input)).toThrow()
  expect(schools.get(1)).toEqual(previous)
  expect(connection.db.select().from(auditLog).all()).toHaveLength(1)
})
it('requires school-wide school management independently of settings management', () => {
  const previous = schools.get(1)
  connection.sqlite
    .prepare("UPDATE role_permission SET scope='assigned' WHERE permission_code='school.manage'")
    .run()
  expect(() =>
    schools.update(1, { ...setupInput.school, expectedUpdatedAt: previous.updatedAt }),
  ).toThrow()
  expect(schools.get(1)).toEqual(previous)
  connection.sqlite
    .prepare("DELETE FROM role_permission WHERE permission_code='school.manage'")
    .run()
  expect(() =>
    schools.update(1, { ...setupInput.school, expectedUpdatedAt: previous.updatedAt }),
  ).toThrow()
})
it('paginates users, normalizes username uniqueness and omits password hashes', async () => {
  const role = roles.list(1).find((role) => role.code === 'finance')!
  await users.create(1, {
    username: 'cashier',
    email: '',
    password: 'another secure password',
    roleIds: [role.id],
  })
  const page = users.list(1, { page: 1, pageSize: 1, search: '' })
  expect(page.total).toBe(2)
  expect(page.items).toHaveLength(1)
  expect(JSON.stringify(page)).not.toMatch(/password|scrypt/)
  await expect(
    users.create(1, {
      username: 'CASHIER',
      email: '',
      password: 'another secure password',
      roleIds: [],
    }),
  ).rejects.toMatchObject({ code: 'CONFLICT' })
  expect(users.list(1, { page: 1, pageSize: 25, search: 'cash' }).items).toHaveLength(1)
})
it('prevents last-super-admin removal and invalidates sessions after password reset', async () => {
  const current = auth.requireUser(1)
  const target = new UserRepository(connection.db).find(current.schoolId, current.id)!
  expect(() =>
    users.update(1, {
      id: target.id,
      email: '',
      active: false,
      roleIds: target.roleIds,
      expectedUpdatedAt: target.updatedAt,
    }),
  ).toThrow('อย่างน้อยหนึ่งคน')
  await users.resetPassword(1, { id: target.id, password: 'a replacement secure password' })
  expect(auth.current(1)).toBeNull()
  expect(
    (await auth.login(1, { username: 'admin', password: 'a replacement secure password' })).id,
  ).toBe(target.id)
  expect(JSON.stringify(connection.db.select().from(auditLog).all())).not.toContain(
    'a replacement secure password',
  )
})
it('prevents lower-privilege accounts from assigning or resetting higher-privilege accounts', async () => {
  const adminRole = roles.list(1).find((role) => role.code === 'admin')!
  const superRole = roles.list(1).find((role) => role.code === 'super_admin')!
  await users.create(1, {
    username: 'staff.admin',
    email: '',
    password: 'staff secure password',
    roleIds: [adminRole.id],
  })
  roles.save(1, {
    code: 'privileged',
    name: 'Privileged',
    grants: [{ code: 'security.manage', scope: 'school' }],
  })
  const privileged = roles.list(1).find((role) => role.code === 'privileged')!
  const target = await users.create(1, {
    username: 'privileged.account',
    email: '',
    password: 'privileged secure password',
    roleIds: [privileged.id],
  })
  await auth.login(2, { username: 'staff.admin', password: 'staff secure password' })
  await expect(
    users.create(2, {
      username: 'bad.admin',
      email: '',
      password: 'another secure password',
      roleIds: [superRole.id],
    }),
  ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  await expect(
    users.resetPassword(2, { id: target.id, password: 'a malicious reset password' }),
  ).rejects.toMatchObject({ code: 'FORBIDDEN' })
})
it('does not expand assigned permissions into school-wide access and locks the root role', async () => {
  roles.save(1, {
    code: 'scoped',
    name: 'Scoped',
    grants: [{ code: 'user.manage', scope: 'assigned' }],
  })
  const scoped = roles.list(1).find((role) => role.code === 'scoped')!
  await users.create(1, {
    username: 'scoped.user',
    email: '',
    password: 'another secure password',
    roleIds: [scoped.id],
  })
  await auth.login(2, { username: 'scoped.user', password: 'another secure password' })
  expect(() => users.list(2, { page: 1, pageSize: 25, search: '' })).toThrow()
  const superRole = roles.list(1).find((role) => role.code === 'super_admin')!
  expect(() =>
    roles.save(1, { ...superRole, grants: [], expectedUpdatedAt: superRole.updatedAt }),
  ).toThrow()
})
it('rolls back user creation if its audit write fails', async () => {
  connection.sqlite.exec(
    "CREATE TRIGGER reject_user_audit BEFORE INSERT ON audit_log WHEN NEW.action = 'user.create' BEGIN SELECT RAISE(ABORT, 'test'); END",
  )
  await expect(
    users.create(1, {
      username: 'rollback',
      email: '',
      password: 'rollback secure password',
      roleIds: [],
    }),
  ).rejects.toThrow()
  expect(users.list(1, { page: 1, pageSize: 25, search: 'rollback' }).total).toBe(0)
})
