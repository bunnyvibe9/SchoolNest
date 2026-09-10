import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { openDatabase } from '../src/main/database/database'
import { SetupService } from '../src/main/services/setup.service'
import { AuthService } from '../src/main/services/auth.service'
import { AuthRepository } from '../src/main/repositories/auth.repository'
import { UserRepository } from '../src/main/repositories/user.repository'
import { UserService } from '../src/main/services/user.service'
import { RoleService } from '../src/main/services/role.service'
import { StudentService } from '../src/main/services/student.service'
import { userProfile } from '../src/main/database/schema/profile'
import { student, guardian } from '../src/main/database/schema/student'
import { school } from '../src/main/database/schema/school'
import { setupInput } from './fixtures'
import type { StudentDetails } from '../src/shared/schemas/student'
let directory: string,
  connection: ReturnType<typeof openDatabase>,
  auth: AuthService,
  users: UserService,
  students: StudentService,
  pupil: StudentDetails,
  studentRole: string,
  parentRole: string
const query = { page: 1, pageSize: 25, search: '' }
beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'school-profiles-'))
  connection = openDatabase(join(directory, 'school.db'), resolve('src/main/database/migrations'))
  await new SetupService(connection.db).complete(setupInput)
  auth = new AuthService(new AuthRepository(connection.db))
  await auth.login(1, setupInput.admin)
  users = new UserService(connection.db, auth)
  students = new StudentService(connection.db, auth)
  const roles = new RoleService(connection.db, auth).list(1)
  studentRole = roles.find((r) => r.code === 'student')!.id
  parentRole = roles.find((r) => r.code === 'parent')!.id
  pupil = students.save(1, {
    data: {
      studentCode: 'STD-PROFILE',
      prefix: '',
      firstName: 'สมชาย',
      lastName: 'ตัวอย่าง',
      firstNameEn: '',
      lastNameEn: '',
      nickname: '',
      nationalId: '',
      birthDate: null,
      gender: 'unspecified',
      phone: '0811111111',
      email: '',
      address: 'private address',
      admissionDate: null,
      status: 'studying',
      active: true,
    },
    guardians: [
      {
        data: {
          firstName: 'สมหญิง',
          lastName: 'ตัวอย่าง',
          phone: '0822222222',
          email: '',
          address: 'private guardian address',
          occupation: '',
        },
        relationship: 'มารดา',
        isPrimary: true,
      },
    ],
  })
})
afterEach(() => {
  connection.close()
  rmSync(directory, { recursive: true, force: true })
})
const account = { username: 'student.account', password: 'profile secure password', email: '' }
it('requires matching profiles without granting a student/parent portal or broad reads', async () => {
  await expect(users.create(1, { ...account, roleIds: [studentRole] })).rejects.toThrow(
    'ผูกประวัตินักเรียน',
  )
  await expect(
    users.create(1, { ...account, roleIds: [parentRole], studentId: pupil.id }),
  ).rejects.toThrow('ผูกประวัติผู้ปกครอง')
  const created = await users.create(1, { ...account, roleIds: [studentRole], studentId: pupil.id })
  expect(created.studentId).toBe(pupil.id)
  expect(created.guardianId).toBeNull()
  const session = await auth.login(2, { username: account.username, password: account.password })
  expect(session.permissions).toEqual([])
  expect(() => students.get(2, pupil.id)).toThrow('ไม่มีสิทธิ์')
  expect(() => users.profileReferences(2, { ...query, kind: 'student' })).toThrow('ไม่มีสิทธิ์')
  const found = users.profileReferences(1, { ...query, kind: 'student', search: 'STD-PROFILE' })
  expect(found.items).toEqual([{ id: pupil.id, label: 'STD-PROFILE · สมชาย ตัวอย่าง' }])
  expect(
    Object.keys(users.profileReferences(1, { ...query, kind: 'guardian' }).items[0]!).sort(),
  ).toEqual(['id', 'label'])
})
it('merges omitted profile fields, rejects multiple identities in Main and SQLite, and invalidates sessions after relinking', async () => {
  await users.create(1, { ...account, roleIds: [studentRole], studentId: pupil.id })
  await auth.login(2, { username: account.username, password: account.password })
  const created = users.list(1, { ...query, search: account.username }).items[0]!
  expect(() =>
    users.update(1, {
      id: created.id,
      email: '',
      active: true,
      roleIds: [parentRole],
      guardianId: pupil.guardians[0]!.id,
      expectedUpdatedAt: created.updatedAt,
    }),
  ).toThrow('ไม่เกินหนึ่งประเภท')
  expect(() =>
    connection.sqlite
      .prepare('UPDATE user_profile SET guardian_id = ? WHERE user_id = ?')
      .run(pupil.guardians[0]!.id, created.id),
  ).toThrow('CHECK')
  const updated = users.update(1, {
    id: created.id,
    email: '',
    active: true,
    roleIds: [parentRole],
    studentId: null,
    guardianId: pupil.guardians[0]!.id,
    expectedUpdatedAt: created.updatedAt,
  })
  expect(updated.studentId).toBeNull()
  expect(updated.guardianId).toBe(pupil.guardians[0]!.id)
  expect(auth.current(2)).toBeNull()
  const preserved = users.update(1, {
    id: updated.id,
    email: '',
    active: true,
    roleIds: [parentRole],
    expectedUpdatedAt: updated.updatedAt,
  })
  expect(preserved.guardianId).toBe(updated.guardianId)
  expect(() =>
    users.update(1, {
      id: preserved.id,
      email: '',
      active: true,
      roleIds: [parentRole],
      guardianId: null,
      expectedUpdatedAt: preserved.updatedAt,
    }),
  ).toThrow('ผูกประวัติผู้ปกครอง')
})
it('requires linked accounts to be disabled before student archival and rejects reactivation against inactive profiles', async () => {
  const created = await users.create(1, { ...account, roleIds: [studentRole], studentId: pupil.id })
  const archive = {
    id: pupil.id,
    expectedUpdatedAt: pupil.updatedAt,
    data: { ...pupil.data, active: false },
    guardians: [],
  }
  expect(() => students.save(1, archive)).toThrow('ปิดบัญชี')
  const disabled = users.update(1, {
    id: created.id,
    email: '',
    active: false,
    roleIds: [studentRole],
    expectedUpdatedAt: created.updatedAt,
  })
  students.save(1, archive)
  expect(() =>
    users.update(1, {
      id: disabled.id,
      email: '',
      active: true,
      roleIds: [studentRole],
      expectedUpdatedAt: disabled.updatedAt,
    }),
  ).toThrow('ไม่ได้เปิดใช้งาน')
})
it('rejects cross-school profiles and keeps references private and school-scoped', async () => {
  const schoolId = randomUUID(),
    studentId = randomUUID(),
    guardianId = randomUUID(),
    now = new Date().toISOString()
  connection.db
    .insert(school)
    .values({ id: schoolId, code: 'FOREIGN', nameTh: 'อื่น', createdAt: now, updatedAt: now })
    .run()
  connection.db
    .insert(student)
    .values({ id: studentId, schoolId, ...pupil.data, createdAt: now, updatedAt: now })
    .run()
  connection.db
    .insert(guardian)
    .values({
      id: guardianId,
      schoolId,
      firstName: 'อื่น',
      lastName: 'อื่น',
      createdAt: now,
      updatedAt: now,
    })
    .run()
  await expect(users.create(1, { ...account, roleIds: [studentRole], studentId })).rejects.toThrow(
    'ในโรงเรียนนี้',
  )
  await expect(users.create(1, { ...account, roleIds: [parentRole], guardianId })).rejects.toThrow(
    'ในโรงเรียนนี้',
  )
  expect(users.profileReferences(1, { ...query, kind: 'guardian', id: guardianId }).total).toBe(0)
  expect(connection.db.select().from(userProfile).all()).toHaveLength(0)
})
it('rolls back account roles, profiles and versions on audit failure without invalidating a valid session', async () => {
  await users.create(1, { ...account, roleIds: [studentRole], studentId: pupil.id })
  await auth.login(2, { username: account.username, password: account.password })
  const created = users.list(1, { ...query, search: account.username }).items[0]!
  connection.sqlite.exec(
    "CREATE TRIGGER reject_profile_audit BEFORE INSERT ON audit_log BEGIN SELECT RAISE(ABORT,'reject'); END",
  )
  expect(() =>
    users.update(1, {
      id: created.id,
      email: '',
      active: true,
      roleIds: [parentRole],
      studentId: null,
      guardianId: pupil.guardians[0]!.id,
      expectedUpdatedAt: created.updatedAt,
    }),
  ).toThrow()
  expect(users.list(1, { ...query, search: account.username }).items[0]).toMatchObject({
    studentId: pupil.id,
    guardianId: null,
    roleIds: [studentRole],
    updatedAt: created.updatedAt,
  })
  expect(auth.current(2)?.id).toBe(created.id)
})

it('keeps account versions monotonic across profile edits, logins and password resets in the same millisecond', async () => {
  const created = await users.create(1, { ...account, roleIds: [studentRole], studentId: pupil.id })
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(created.updatedAt))
  try {
    const updated = users.update(1, {
      id: created.id,
      email: '',
      active: true,
      roleIds: [studentRole],
      expectedUpdatedAt: created.updatedAt,
    })
    expect(updated.updatedAt > created.updatedAt).toBe(true)
    const repository = new AuthRepository(connection.db)
    repository.recordLogin(created.id)
    const loggedIn = users.list(1, { ...query, search: account.username }).items[0]!
    expect(loggedIn.updatedAt > updated.updatedAt).toBe(true)
    new UserRepository(connection.db).resetPassword(
      created.id,
      repository.findByUsername(account.username)!.passwordHash,
    )
    expect(
      users.list(1, { ...query, search: account.username }).items[0]!.updatedAt >
        loggedIn.updatedAt,
    ).toBe(true)
    expect(() =>
      users.update(1, {
        id: created.id,
        email: '',
        active: true,
        roleIds: [studentRole],
        expectedUpdatedAt: updated.updatedAt,
      }),
    ).toThrow('ข้อมูลถูกเปลี่ยนแล้ว')
  } finally {
    vi.useRealTimers()
  }
})
