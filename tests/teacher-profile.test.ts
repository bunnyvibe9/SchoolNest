import { beforeEach, afterEach, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { openDatabase } from '../src/main/database/database'
import { SetupService } from '../src/main/services/setup.service'
import { AuthService } from '../src/main/services/auth.service'
import { AuthRepository } from '../src/main/repositories/auth.repository'
import { AcademicService } from '../src/main/services/academic.service'
import { UserService } from '../src/main/services/user.service'
import { RoleService } from '../src/main/services/role.service'
import { setupInput } from './fixtures'
import type { AcademicData } from '../src/shared/schemas/academic'
let folder: string,
  connection: ReturnType<typeof openDatabase>,
  auth: AuthService,
  academics: AcademicService,
  users: UserService,
  roleId: string
const query = { page: 1, pageSize: 25, search: '' }
const person: AcademicData<'employee'> = {
  employeeCode: 'T001',
  firstName: 'สมชาย',
  lastName: 'ใจดี',
  prefix: '',
  firstNameEn: '',
  lastNameEn: '',
  phone: '0811111111',
  email: '',
  position: '',
  department: '',
  hireDate: null,
  status: 'active',
  active: true,
  teachingRoles: ['teacher'],
}
beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'school-teacher-'))
  connection = openDatabase(join(folder, 'school.db'), resolve('src/main/database/migrations'))
  await new SetupService(connection.db).complete(setupInput)
  auth = new AuthService(new AuthRepository(connection.db))
  await auth.login(1, setupInput.admin)
  academics = new AcademicService(connection.db, auth)
  users = new UserService(connection.db, auth)
  roleId = new RoleService(connection.db, auth).list(1).find((role) => role.code === 'teacher')!.id
})
afterEach(() => {
  connection.close()
  rmSync(folder, { recursive: true, force: true })
})
it('validates employee profile roles on creation, editing and personnel changes', async () => {
  const teacher = academics.save(1, { kind: 'employee', data: person })
  const input = {
    username: 'teacher.one',
    password: 'teacher secure password',
    email: '',
    roleIds: [roleId],
  }
  await expect(users.create(1, input)).rejects.toThrow('ผูกบุคลากร')
  const user = await users.create(1, { ...input, employeeId: teacher.id })
  expect(user.employeeId).toBe(teacher.id)
  expect(() =>
    users.update(1, {
      id: user.id,
      email: '',
      active: true,
      roleIds: [roleId],
      employeeId: null,
      expectedUpdatedAt: user.updatedAt,
    }),
  ).toThrow('ผูกบุคลากร')
  expect(() =>
    academics.save(1, {
      kind: 'employee',
      id: teacher.id,
      expectedUpdatedAt: teacher.updatedAt,
      data: { ...person, teachingRoles: [] },
    }),
  ).toThrow('ยังมีบัญชี')
  expect(() =>
    academics.save(1, {
      kind: 'employee',
      id: teacher.id,
      expectedUpdatedAt: teacher.updatedAt,
      data: { ...person, active: false },
    }),
  ).toThrow('ปิดบัญชี')
  users.update(1, {
    id: user.id,
    email: '',
    active: false,
    roleIds: [roleId],
    expectedUpdatedAt: user.updatedAt,
  })
  expect(
    academics.save(1, {
      kind: 'employee',
      id: teacher.id,
      expectedUpdatedAt: teacher.updatedAt,
      data: { ...person, active: false },
    }).data.active,
  ).toBe(false)
})
it('scopes list, direct IDs and picker references to assigned teaching records', async () => {
  const teacher = academics.save(1, { kind: 'employee', data: person })
  const year = academics.list(1, 'year', query).items[0]!,
    term = academics.list(1, 'semester', query).items[0]!
  const level = academics.save(1, {
    kind: 'level',
    data: { code: 'P1', nameTh: 'ป.1', nameEn: '', levelNo: 1, sortOrder: 1, active: true },
  })
  const room = academics.save(1, {
    kind: 'classroom',
    data: {
      code: 'P1-1',
      name: 'ป.1/1',
      academicYearId: year.id,
      gradeLevelId: level.id,
      homeroomTeacherId: null,
      capacity: 30,
      active: true,
    },
  })
  const subject = academics.save(1, {
    kind: 'subject',
    data: {
      code: 'MATH',
      nameTh: 'คณิตศาสตร์',
      nameEn: '',
      description: '',
      credit: 1,
      active: true,
    },
  })
  const hiddenSubject = academics.save(1, {
    kind: 'subject',
    data: {
      code: 'ENG',
      nameTh: 'ภาษาอังกฤษ',
      nameEn: '',
      description: '',
      credit: 1,
      active: true,
    },
  })
  const data: AcademicData<'course'> = {
    code: 'MATH-P1',
    semesterId: term.id,
    classroomId: room.id,
    subjectId: subject.id,
    gradingSchemeId: academics.schemes(1)[0]!.id,
    maxScore: 100,
    active: true,
    teachers: [{ teacherId: teacher.id, role: 'main' }],
  }
  const course = academics.save(1, { kind: 'course', data })
  const hidden = academics.save(1, {
    kind: 'course',
    data: { ...data, code: 'ENG-P1', subjectId: hiddenSubject.id, teachers: [] },
  })
  await users.create(1, {
    username: 'teacher.one',
    password: 'teacher secure password',
    email: '',
    roleIds: [roleId],
    employeeId: teacher.id,
  })
  await auth.login(2, { username: 'teacher.one', password: 'teacher secure password' })
  expect(academics.list(2, 'course', query).items.map((row) => row.id)).toEqual([course.id])
  expect(academics.list(2, 'subject', query).items.map((row) => row.id)).toEqual([subject.id])
  expect(academics.list(2, 'year', query).items.map((row) => row.id)).toEqual([year.id])
  expect(academics.list(2, 'semester', query).items.map((row) => row.id)).toEqual([term.id])
  expect(academics.list(2, 'level', query).items.map((row) => row.id)).toEqual([level.id])
  expect(academics.list(2, 'classroom', query).items.map((row) => row.id)).toEqual([room.id])
  expect(academics.get(2, 'course', { id: course.id }).id).toBe(course.id)
  expect(() => academics.get(2, 'course', { id: hidden.id })).toThrow('สิทธิ์เข้าถึง')
  expect(academics.references(2, 'subject', query).items.map((row) => row.id)).toEqual([subject.id])
  expect(() => academics.reference(2, 'subject', hiddenSubject.id)).toThrow('สิทธิ์เข้าถึง')
  expect(() => academics.save(2, { kind: 'course', data: { ...data, code: 'FORBIDDEN' } })).toThrow(
    'ไม่มีสิทธิ์',
  )
})
