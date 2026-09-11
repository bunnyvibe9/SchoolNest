import { seedAssessments } from '../scripts/seed-assessments'
import { beforeEach, afterEach, it, expect } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { openDatabase } from '../src/main/database/database'
import { SetupService } from '../src/main/services/setup.service'
import { AuthService } from '../src/main/services/auth.service'
import { AuthRepository } from '../src/main/repositories/auth.repository'
import { AcademicService } from '../src/main/services/academic.service'
import { AssessmentService } from '../src/main/services/assessment.service'
import { UserService } from '../src/main/services/user.service'
import { RoleService } from '../src/main/services/role.service'
import { assessmentWeightTotal } from '../src/shared/schemas/assessment'
import { seedAcademics } from '../scripts/seed-academics'
import { setupInput } from './fixtures'
import type { AcademicItem } from '../src/shared/schemas/academic'
let directory: string,
  connection: ReturnType<typeof openDatabase>,
  auth: AuthService,
  academics: AcademicService,
  service: AssessmentService,
  courses: Extract<AcademicItem, { kind: 'course' }>[]
const query = { page: 1, pageSize: 100, search: '' },
  data = {
    name: 'สอบย่อย',
    description: '',
    maxScore: '20',
    weight: '25',
    sortOrder: 1,
    active: true,
  }
beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'school-assessments-'))
  connection = openDatabase(join(directory, 'school.db'), resolve('src/main/database/migrations'))
  await new SetupService(connection.db).complete(setupInput)
  auth = new AuthService(new AuthRepository(connection.db))
  await auth.login(1, setupInput.admin)
  academics = new AcademicService(connection.db, auth)
  seedAcademics(academics, 1)
  service = new AssessmentService(connection.db, auth)
  courses = academics
    .list(1, 'course', query)
    .items.filter((row): row is Extract<AcademicItem, { kind: 'course' }> => row.kind === 'course')
})
afterEach(() => {
  connection.close()
  rmSync(directory, { recursive: true, force: true })
})
it('adds exact hundredths and refuses excess active weight, including reactivation', () => {
  const courseId = courses[0]!.id
  const first = service.save(1, { ...data, courseId, weight: '33.33' })
  service.save(1, { ...data, courseId, name: 'กลางภาค', weight: '33.33' })
  service.save(1, { ...data, courseId, name: 'ปลายภาค', weight: '33.34' })
  expect(assessmentWeightTotal([33.33, 33.33, 33.34])).toBe(10000)
  expect(service.list(1, { ...query, courseId, search: 'สอบย่อย' })).toMatchObject({
    total: 1,
    activeWeight: '100.00',
  })
  expect(() => service.save(1, { ...data, courseId, name: 'เกิน', weight: '0.01' })).toThrow('100%')
  const archived = service.save(1, {
    ...data,
    courseId,
    weight: first.weight,
    id: first.id,
    expectedUpdatedAt: first.updatedAt,
    active: false,
  })
  expect(service.list(1, { ...query, courseId }).activeWeight).toBe('66.67')
  service.save(1, { ...data, courseId, name: 'ทดแทน', weight: '33.33' })
  expect(() =>
    service.save(1, {
      ...data,
      courseId,
      weight: archived.weight,
      id: archived.id,
      expectedUpdatedAt: archived.updatedAt,
      active: true,
    }),
  ).toThrow('100%')
})
it('validates decimal inputs, orders pages and escapes literal search characters', () => {
  const courseId = courses[0]!.id
  for (const weight of ['0', '-1', '1e2', '100.01', '0.001', 'NaN'])
    expect(() => service.save(1, { ...data, courseId, weight })).toThrow()
  for (const maxScore of ['0', '10000.01', '0.001'])
    expect(() => service.save(1, { ...data, courseId, maxScore })).toThrow()
  service.save(1, { ...data, courseId, name: 'งาน_100%', sortOrder: 9 })
  service.save(1, { ...data, courseId, name: 'โครงงาน', sortOrder: 1 })
  const result = service.list(1, { ...query, courseId, pageSize: 1 })
  expect(result.items[0]!.name).toBe('โครงงาน')
  expect(result.total).toBe(2)
  expect(
    service.list(1, { ...query, courseId, search: '_100%' }).items.map((row) => row.name),
  ).toEqual(['งาน_100%'])
  expect(service.get(1, result.items[0]!.id).maxScore).toBe('20.00')
})
it('protects course identity, archival, duplicate names and optimistic versions', () => {
  const offering = courses[0]!,
    other = courses.find((row) => row.data.classroomId !== offering.data.classroomId)!,
    row = service.save(1, { ...data, courseId: offering.id })
  expect(() => service.save(1, { ...data, courseId: offering.id })).toThrow()
  expect(() =>
    academics.save(1, {
      kind: 'course',
      id: offering.id,
      expectedUpdatedAt: offering.updatedAt,
      data: { ...offering.data, classroomId: other.data.classroomId },
    }),
  ).toThrow('รายการประเมิน')
  expect(() =>
    academics.save(1, {
      kind: 'course',
      id: offering.id,
      expectedUpdatedAt: offering.updatedAt,
      data: { ...offering.data, active: false },
    }),
  ).toThrow('ปิดรายการประเมิน')
  const archived = service.save(1, {
    ...data,
    courseId: offering.id,
    id: row.id,
    expectedUpdatedAt: row.updatedAt,
    active: false,
  })
  expect(() =>
    service.save(1, {
      ...data,
      courseId: offering.id,
      id: row.id,
      expectedUpdatedAt: row.updatedAt,
    }),
  ).toThrow('ข้อมูลถูกเปลี่ยนแล้ว')
  expect(() =>
    service.save(1, {
      ...data,
      courseId: other.id,
      id: row.id,
      expectedUpdatedAt: archived.updatedAt,
    }),
  ).toThrow('ไม่พบรายการ')
  academics.save(1, {
    kind: 'course',
    id: offering.id,
    expectedUpdatedAt: offering.updatedAt,
    data: { ...offering.data, active: false },
  })
  expect(() =>
    service.save(1, {
      ...data,
      courseId: offering.id,
      id: row.id,
      expectedUpdatedAt: archived.updatedAt,
    }),
  ).toThrow('ปิดใช้งาน')
})
it('supports grade-only assigned accounts without granting broader academic records or foreign-course writes', async () => {
  const first = courses[0]!,
    other = courses.find(
      (row) => row.data.teachers[0]!.teacherId !== first.data.teachers[0]!.teacherId,
    )!
  const hidden = service.save(1, { ...data, courseId: other.id })
  const roles = new RoleService(connection.db, auth)
  roles.save(1, {
    code: 'grade_only',
    name: 'ผู้ประเมิน',
    grants: [
      { code: 'grade.read', scope: 'assigned' },
      { code: 'grade.manage', scope: 'assigned' },
    ],
  })
  const role = roles.list(1).find((row) => row.code === 'grade_only')!
  await new UserService(connection.db, auth).create(1, {
    username: 'grade.teacher',
    password: 'grade teacher password',
    email: '',
    roleIds: [role.id],
    employeeId: first.data.teachers[0]!.teacherId,
  })
  await auth.login(2, { username: 'grade.teacher', password: 'grade teacher password' })
  const own = service.save(2, { ...data, courseId: first.id })
  expect(service.get(2, own.id).id).toBe(own.id)
  expect(() => service.get(2, hidden.id)).toThrow('ไม่พบรายการ')
  expect(() => service.list(2, { ...query, courseId: other.id })).toThrow('ไม่พบรายวิชา')
  expect(() => service.save(2, { ...data, courseId: other.id, name: 'ห้าม' })).toThrow(
    'ไม่พบรายวิชา',
  )
  expect(academics.references(2, 'course', query).items.some((row) => row.id === first.id)).toBe(
    true,
  )
  expect(academics.references(2, 'course', query).items.some((row) => row.id === other.id)).toBe(
    false,
  )
  expect(() => academics.list(2, 'course', query)).toThrow('ไม่มีสิทธิ์')
  expect(() => academics.references(2, 'employee', query)).toThrow('ไม่มีสิทธิ์')
})
it('does not turn school-wide read permission into school-wide write permission', async () => {
  const first = courses[0]!,
    other = courses.find(
      (row) => row.data.teachers[0]!.teacherId !== first.data.teachers[0]!.teacherId,
    )!,
    row = service.save(1, { ...data, courseId: other.id }),
    roles = new RoleService(connection.db, auth)
  roles.save(1, {
    code: 'grade_mixed',
    name: 'อ่านทั้งโรงเรียน',
    grants: [
      { code: 'grade.read', scope: 'school' },
      { code: 'grade.manage', scope: 'assigned' },
    ],
  })
  await new UserService(connection.db, auth).create(1, {
    username: 'mixed.teacher',
    password: 'mixed teacher password',
    email: '',
    roleIds: [roles.list(1).find((row) => row.code === 'grade_mixed')!.id],
    employeeId: first.data.teachers[0]!.teacherId,
  })
  await auth.login(2, { username: 'mixed.teacher', password: 'mixed teacher password' })
  expect(service.get(2, row.id).id).toBe(row.id)
  expect(() =>
    service.save(2, {
      ...data,
      courseId: other.id,
      id: row.id,
      expectedUpdatedAt: row.updatedAt,
      active: false,
    }),
  ).toThrow('ไม่พบรายวิชา')
})
it('rolls back assessment updates and their weight totals on audit failure', () => {
  const courseId = courses[0]!.id,
    row = service.save(1, { ...data, courseId })
  connection.sqlite.exec(
    "CREATE TRIGGER reject_assessment_audit BEFORE INSERT ON audit_log BEGIN SELECT RAISE(ABORT,'reject'); END",
  )
  expect(() => service.save(1, { ...data, courseId, name: 'เพิ่มใหม่' })).toThrow()
  expect(() =>
    service.save(1, {
      ...data,
      courseId,
      id: row.id,
      expectedUpdatedAt: row.updatedAt,
      weight: '50',
    }),
  ).toThrow()
  expect(service.get(1, row.id)).toEqual(row)
  expect(service.list(1, { ...query, courseId })).toMatchObject({ total: 1, activeWeight: '25.00' })
  expect(() => service.list(99, { ...query, courseId })).toThrow()
})

it('seeds three complete-weight assessment definitions per course atomically', () => {
  connection.sqlite.exec(
    "CREATE TRIGGER reject_assessment_seed BEFORE INSERT ON audit_log WHEN NEW.action='assessment.create' AND (SELECT count(*) FROM assessment)>2 BEGIN SELECT RAISE(ABORT,'reject'); END",
  )
  expect(() => connection.db.transaction(() => seedAssessments(academics, service, 1))).toThrow()
  expect(service.list(1, { ...query, courseId: courses[0]!.id }).total).toBe(0)
  connection.sqlite.exec('DROP TRIGGER reject_assessment_seed')
  seedAssessments(academics, service, 1)
  for (const course of courses)
    expect(service.list(1, { ...query, courseId: course.id })).toMatchObject({
      total: 3,
      activeWeight: '100.00',
    })
})
