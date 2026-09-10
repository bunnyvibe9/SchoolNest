import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { openDatabase } from '../src/main/database/database'
import { SetupService } from '../src/main/services/setup.service'
import { AuthService } from '../src/main/services/auth.service'
import { AuthRepository } from '../src/main/repositories/auth.repository'
import { AcademicService } from '../src/main/services/academic.service'
import { SystemRepository } from '../src/main/repositories/system.repository'
import { RoleService } from '../src/main/services/role.service'
import { UserService } from '../src/main/services/user.service'
import { school } from '../src/main/database/schema/school'
import { employeeRole } from '../src/main/database/schema/employee'
import { courseTeacher } from '../src/main/database/schema/teaching'
import { gradingSchemeItem } from '../src/main/database/schema/grade'
import { setupInput } from './fixtures'
import { seedStudents } from '../scripts/seed-students'
import { StudentService } from '../src/main/services/student.service'
import { EnrollmentService } from '../src/main/services/enrollment.service'
import { seedAcademics } from '../scripts/seed-academics'
import type { AcademicData } from '../src/shared/schemas/academic'
let folder: string,
  connection: ReturnType<typeof openDatabase>,
  auth: AuthService,
  service: AcademicService
const query = { page: 1, pageSize: 25, search: '' }
const teacherData: AcademicData<'employee'> = {
  employeeCode: 'T001',
  prefix: 'นาย',
  firstName: 'สมชาย',
  lastName: 'ใจดี',
  firstNameEn: '',
  lastNameEn: '',
  phone: '0812345678',
  email: '',
  position: 'ครู',
  department: '',
  hireDate: null,
  status: 'active',
  active: true,
  teachingRoles: ['teacher'],
}
beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'school-academic-'))
  connection = openDatabase(join(folder, 'school.db'), resolve('src/main/database/migrations'))
  await new SetupService(connection.db).complete(setupInput)
  auth = new AuthService(new AuthRepository(connection.db))
  await auth.login(1, setupInput.admin)
  service = new AcademicService(connection.db, auth)
})
afterEach(() => {
  vi.useRealTimers()
  connection.close()
  rmSync(folder, { recursive: true, force: true })
})
it('seeds connected academic demo data atomically and supports Thai course search', () => {
  connection.sqlite.exec(
    "CREATE TRIGGER reject_seed BEFORE INSERT ON course BEGIN SELECT RAISE(ABORT, 'seed rejected'); END",
  )
  expect(() => connection.db.transaction(() => seedAcademics(service, 1))).toThrow()
  expect(service.list(1, 'employee', query).total).toBe(0)
  connection.sqlite.exec('DROP TRIGGER reject_seed')
  connection.db.transaction(() => seedAcademics(service, 1))
  expect(service.list(1, 'employee', query).total).toBe(5)
  expect(service.list(1, 'level', query).total).toBe(4)
  expect(service.list(1, 'classroom', query).total).toBe(3)
  expect(service.list(1, 'subject', query).total).toBe(5)
  expect(service.list(1, 'course', query).total).toBe(15)
  const math = service.list(1, 'course', { ...query, search: 'คณิตศาสตร์' })
  expect(math.total).toBe(3)
  expect(math.items[0]?.label).toBe('คณิตศาสตร์')
  const students = new StudentService(connection.db, auth)
  connection.db.transaction(() =>
    seedStudents(service, students, new EnrollmentService(connection.db, auth), 1),
  )
  expect(students.list(1, query).total).toBe(30)
  expect(students.guardianReferences(1, query).total).toBe(15)
  expect(connection.sqlite.pragma('foreign_key_check')).toEqual([])
})
it('invalidates stale calendar versions even when current flags switch within one millisecond', () => {
  const old = service.list(1, 'year', query).items[0]!
  if (old.kind !== 'year') throw new Error('Expected academic year')
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(old.updatedAt))
  service.save(1, {
    kind: 'year',
    data: {
      name: '2570',
      startDate: '2027-05-01',
      endDate: '2028-04-30',
      active: true,
      isCurrent: true,
    },
  })
  expect(service.get(1, 'year', { id: old.id }).updatedAt > old.updatedAt).toBe(true)
  expect(() =>
    service.save(1, {
      kind: old.kind,
      id: old.id,
      expectedUpdatedAt: old.updatedAt,
      data: old.data,
    }),
  ).toThrow('ข้อมูลถูกเปลี่ยนแล้ว')
})
function offering() {
  const year = service.list(1, 'year', query).items[0]!
  const term = service.list(1, 'semester', query).items[0]!
  const teacher = service.save(1, { kind: 'employee', data: teacherData })
  const level = service.save(1, {
    kind: 'level',
    data: { code: 'P1', nameTh: 'ป.1', nameEn: '', levelNo: 1, sortOrder: 1, active: true },
  })
  const classroom = service.save(1, {
    kind: 'classroom',
    data: {
      academicYearId: year.id,
      gradeLevelId: level.id,
      code: 'P1-1',
      name: 'ป.1/1',
      homeroomTeacherId: teacher.id,
      capacity: 40,
      active: true,
    },
  })
  const subject = service.save(1, {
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
  const data: AcademicData<'course'> = {
    semesterId: term.id,
    subjectId: subject.id,
    classroomId: classroom.id,
    gradingSchemeId: service.schemes(1)[0]!.id,
    code: 'MATH-2569-1-P1',
    maxScore: 100,
    active: true,
    teachers: [{ teacherId: teacher.id, role: 'main' }],
  }
  const course = service.save(1, { kind: 'course', data })
  return { year, term, teacher, level, classroom, subject, course, data }
}
it('creates real teaching relations, paginates and returns default grading ranges', () => {
  const result = offering()
  expect(service.get(1, 'course', { id: result.course.id }).data).toEqual(result.data)
  expect(connection.db.select().from(courseTeacher).all()).toHaveLength(1)
  expect(connection.db.select().from(employeeRole).all()).toHaveLength(1)
  expect(connection.db.select().from(gradingSchemeItem).all()).toHaveLength(8)
  expect(connection.sqlite.pragma('foreign_key_check')).toEqual([])
  expect(service.list(1, 'employee', { ...query, teachersOnly: true, pageSize: 1 }).total).toBe(1)
  expect(service.list(1, 'subject', { ...query, search: '%' }).total).toBe(0)
  expect(service.list(1, 'subject', { ...query, search: 'คณิต' }).total).toBe(1)
})
it('switches current year and term atomically and keeps displayed context in the selected year', () => {
  const old = service.list(1, 'year', query).items[0]!
  const year = service.save(1, {
    kind: 'year',
    data: {
      name: '2570',
      startDate: '2027-05-01',
      endDate: '2028-04-30',
      isCurrent: true,
      active: true,
    },
  })
  expect(new SystemRepository(connection.db).context()).toMatchObject({
    academicYear: '2570',
    semester: null,
  })
  expect(service.get(1, 'year', { id: old.id }).data).toMatchObject({ isCurrent: false })
  service.save(1, {
    kind: 'semester',
    data: {
      academicYearId: year.id,
      name: 'เทอมหนึ่ง 2570',
      termNo: 1,
      startDate: '2027-05-01',
      endDate: '2027-10-31',
      isCurrent: true,
      active: true,
    },
  })
  expect(new SystemRepository(connection.db).context().semester).toBe('เทอมหนึ่ง 2570')
  if (old.kind !== 'year') throw new Error('wrong fixture')
  expect(() =>
    service.save(1, {
      kind: old.kind,
      id: old.id,
      expectedUpdatedAt: old.updatedAt,
      data: old.data,
    }),
  ).toThrow('ข้อมูลถูกเปลี่ยน')
})
it('rejects invalid calendar ranges, term overlaps and shrinking a year around existing terms', () => {
  const year = service.list(1, 'year', query).items[0]!
  expect(() =>
    service.save(1, {
      kind: 'semester',
      data: {
        academicYearId: year.id,
        name: 'ทับซ้อน',
        termNo: 2,
        startDate: '2026-10-01',
        endDate: '2027-04-30',
        isCurrent: false,
        active: true,
      },
    }),
  ).toThrow('ทับซ้อน')
  expect(() =>
    service.save(1, {
      kind: 'semester',
      data: {
        academicYearId: year.id,
        name: 'นอกปี',
        termNo: 2,
        startDate: '2028-01-01',
        endDate: '2028-04-30',
        isCurrent: false,
        active: true,
      },
    }),
  ).toThrow('ภายในปี')
  if (year.kind !== 'year') throw new Error('wrong fixture')
  expect(() =>
    service.save(1, {
      kind: year.kind,
      id: year.id,
      expectedUpdatedAt: year.updatedAt,
      data: { ...year.data, endDate: '2026-08-01' },
    }),
  ).toThrow('ครอบคลุม')
})
it('rejects cross-school and cross-year relations and preserves referenced business data', () => {
  const result = offering()
  const foreignSchool = randomUUID()
  connection.db
    .insert(school)
    .values({
      id: foreignSchool,
      code: 'OTHER',
      nameTh: 'อื่น',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })
    .run()
  connection.sqlite
    .prepare(
      'INSERT INTO grade_level (id, school_id, code, name_th, name_en, level_no, sort_order, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, 1, 1, ?, ?)',
    )
    .run(
      foreignSchool,
      foreignSchool,
      'OTHER',
      'ชั้นอื่น',
      '',
      new Date().toISOString(),
      new Date().toISOString(),
    )
  expect(() =>
    service.save(1, {
      kind: 'classroom',
      data: {
        academicYearId: result.year.id,
        gradeLevelId: foreignSchool,
        code: 'BAD',
        name: 'ผิดโรงเรียน',
        homeroomTeacherId: null,
        capacity: 30,
        active: true,
      },
    }),
  ).toThrow('โรงเรียนนี้')
  const year = service.save(1, {
    kind: 'year',
    data: {
      name: '2570',
      startDate: '2027-05-01',
      endDate: '2028-04-30',
      isCurrent: false,
      active: true,
    },
  })
  const term = service.save(1, {
    kind: 'semester',
    data: {
      academicYearId: year.id,
      name: 'เทอม 1',
      termNo: 1,
      startDate: '2027-05-01',
      endDate: '2027-10-31',
      isCurrent: false,
      active: true,
    },
  })
  expect(() =>
    service.save(1, {
      kind: 'course',
      data: { ...result.data, code: 'BAD-YEAR', semesterId: term.id },
    }),
  ).toThrow('ปีการศึกษาเดียวกัน')
  expect(() =>
    service.save(1, {
      kind: 'employee',
      id: result.teacher.id,
      expectedUpdatedAt: result.teacher.updatedAt,
      data: { ...teacherData, active: false },
    }),
  ).toThrow('ยังเป็นครู')
  expect(() => service.get(1, 'level', { id: foreignSchool })).toThrow('สิทธิ์เข้าถึง')
})
it('rolls back current flags and course-teacher assignments when audit fails', () => {
  const result = offering()
  connection.sqlite.exec(
    "CREATE TRIGGER fail_academic_audit BEFORE INSERT ON audit_log BEGIN SELECT RAISE(ABORT, 'test'); END",
  )
  expect(() =>
    service.save(1, {
      kind: 'year',
      data: {
        name: '2570',
        startDate: '2027-05-01',
        endDate: '2028-04-30',
        isCurrent: true,
        active: true,
      },
    }),
  ).toThrow()
  expect(new SystemRepository(connection.db).context().academicYear).toBe('2569')
  expect(() =>
    service.save(1, {
      kind: 'course',
      id: result.course.id,
      expectedUpdatedAt: result.course.updatedAt,
      data: { ...result.data, teachers: [] },
    }),
  ).toThrow()
  expect(connection.db.select().from(courseTeacher).all()).toHaveLength(1)
})
it('allows academic teacher lookups without disclosing HR contact information', async () => {
  offering()
  const roles = new RoleService(connection.db, auth).list(1)
  await new UserService(connection.db, auth).create(1, {
    username: 'academic.staff',
    password: 'academic secure password',
    email: '',
    roleIds: [roles.find((role) => role.code === 'academic')!.id],
  })
  await auth.login(2, { username: 'academic.staff', password: 'academic secure password' })
  expect(() => service.list(2, 'employee', query)).toThrow()
  const result = service.references(2, 'employee', query)
  expect(result.items).toHaveLength(1)
  expect(JSON.stringify(result)).not.toContain(teacherData.phone)
  expect(() =>
    service.save(2, { kind: 'employee', data: { ...teacherData, employeeCode: 'BAD' } }),
  ).toThrow()
})
