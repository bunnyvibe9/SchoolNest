import { seedTimetable } from '../scripts/seed-timetable'
import { beforeEach, afterEach, it, expect } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { openDatabase } from '../src/main/database/database'
import { SetupService } from '../src/main/services/setup.service'
import { AuthService } from '../src/main/services/auth.service'
import { AuthRepository } from '../src/main/repositories/auth.repository'
import { AcademicService } from '../src/main/services/academic.service'
import { TimetableService } from '../src/main/services/timetable.service'
import { UserService } from '../src/main/services/user.service'
import { RoleService } from '../src/main/services/role.service'
import { occursOnWeekday } from '../src/main/services/timetable-rules'
import { seedAcademics } from '../scripts/seed-academics'
import { setupInput } from './fixtures'
import type { AcademicItem } from '../src/shared/schemas/academic'
let directory: string,
  connection: ReturnType<typeof openDatabase>,
  auth: AuthService,
  academics: AcademicService,
  service: TimetableService,
  courses: Extract<AcademicItem, { kind: 'course' }>[]
const query = { page: 1, pageSize: 100, search: '' }
const time = { weekday: 1, startTime: '09:00', endTime: '10:00', active: true }
beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'school-timetable-'))
  connection = openDatabase(join(directory, 'school.db'), resolve('src/main/database/migrations'))
  await new SetupService(connection.db).complete(setupInput)
  auth = new AuthService(new AuthRepository(connection.db))
  await auth.login(1, setupInput.admin)
  academics = new AcademicService(connection.db, auth)
  seedAcademics(academics, 1)
  service = new TimetableService(connection.db, auth)
  courses = academics
    .list(1, 'course', query)
    .items.filter(
      (item): item is Extract<AcademicItem, { kind: 'course' }> => item.kind === 'course',
    )
})
afterEach(() => {
  connection.close()
  rmSync(directory, { recursive: true, force: true })
})
it('rejects classroom and teacher collisions, permits adjacent periods and preserves archived slots', () => {
  const first = courses[0]!,
    sameRoom = courses.find(
      (c) => c.id !== first.id && c.data.classroomId === first.data.classroomId,
    )!,
    sameTeacher = courses.find(
      (c) =>
        c.id !== first.id && c.data.teachers[0]!.teacherId === first.data.teachers[0]!.teacherId,
    )!
  const slot = service.save(1, { courseId: first.id, ...time })
  expect(() => service.save(1, { courseId: sameRoom.id, ...time })).toThrow('ทับซ้อน')
  expect(() => service.save(1, { courseId: sameTeacher.id, ...time })).toThrow('ทับซ้อน')
  service.save(1, { courseId: sameRoom.id, ...time, startTime: '10:00', endTime: '11:00' })
  service.save(1, { courseId: sameTeacher.id, ...time, weekday: 2 })
  const archived = service.save(1, {
    ...time,
    courseId: first.id,
    id: slot.id,
    expectedUpdatedAt: slot.updatedAt,
    active: false,
  })
  service.save(1, { courseId: sameTeacher.id, ...time })
  expect(service.get(1, archived.id).active).toBe(false)
  expect(() =>
    service.save(1, {
      ...time,
      courseId: first.id,
      id: slot.id,
      expectedUpdatedAt: archived.updatedAt,
    }),
  ).toThrow('ทับซ้อน')
  expect(() =>
    service.save(1, {
      ...time,
      courseId: first.id,
      id: slot.id,
      expectedUpdatedAt: slot.updatedAt,
      active: false,
    }),
  ).toThrow('ข้อมูลถูกเปลี่ยนแล้ว')
  expect(service.list(1, { ...query, active: true, weekday: 1 }).total).toBe(2)
})
it('checks assistant teachers and teacher reassignment through the academic service', () => {
  const first = courses[0]!,
    second = courses.find(
      (c) =>
        c.data.classroomId !== first.data.classroomId &&
        c.data.teachers[0]!.teacherId !== first.data.teachers[0]!.teacherId,
    )!
  service.save(1, { courseId: first.id, ...time })
  const slot = service.save(1, { courseId: second.id, ...time })
  expect(() =>
    academics.save(1, {
      kind: 'course',
      id: second.id,
      expectedUpdatedAt: second.updatedAt,
      data: {
        ...second.data,
        teachers: [
          ...second.data.teachers,
          { teacherId: first.data.teachers[0]!.teacherId, role: 'assistant' },
        ],
      },
    }),
  ).toThrow('ทับซ้อน')
  const archived = service.save(1, {
    courseId: second.id,
    ...time,
    id: slot.id,
    expectedUpdatedAt: slot.updatedAt,
    active: false,
  })
  academics.save(1, {
    kind: 'course',
    id: second.id,
    expectedUpdatedAt: second.updatedAt,
    data: {
      ...second.data,
      teachers: [
        ...second.data.teachers,
        { teacherId: first.data.teachers[0]!.teacherId, role: 'assistant' },
      ],
    },
  })
  expect(() =>
    service.save(1, {
      courseId: second.id,
      ...time,
      id: slot.id,
      expectedUpdatedAt: archived.updatedAt,
    }),
  ).toThrow('ทับซ้อน')
})
it('protects course identity, archival and semester dates from bypassing timetable invariants', () => {
  const first = courses[0]!,
    second = courses.find((c) => c.data.classroomId !== first.data.classroomId)!
  const slot = service.save(1, { courseId: first.id, ...time })
  expect(() =>
    academics.save(1, {
      kind: 'course',
      id: first.id,
      expectedUpdatedAt: first.updatedAt,
      data: { ...first.data, active: false },
    }),
  ).toThrow('ปิดตารางเรียน')
  expect(() =>
    academics.save(1, {
      kind: 'course',
      id: first.id,
      expectedUpdatedAt: first.updatedAt,
      data: { ...first.data, classroomId: second.data.classroomId },
    }),
  ).toThrow('มีตารางเรียน')
  const term = academics.get(1, 'semester', { id: first.data.semesterId })
  if (term.kind !== 'semester') throw Error('semester')
  expect(() =>
    academics.save(1, {
      kind: 'semester',
      id: term.id,
      expectedUpdatedAt: term.updatedAt,
      data: { ...term.data, endDate: '2026-10-30' },
    }),
  ).toThrow('มีตารางเรียน')
  service.save(1, {
    ...time,
    courseId: first.id,
    id: slot.id,
    expectedUpdatedAt: slot.updatedAt,
    active: false,
  })
  academics.save(1, {
    kind: 'course',
    id: first.id,
    expectedUpdatedAt: first.updatedAt,
    data: { ...first.data, active: false },
  })
  expect(() => service.save(1, { courseId: first.id, ...time })).toThrow('ปิดใช้งาน')
})
it('scopes lists and direct IDs to assigned courses and denies teacher writes', async () => {
  const first = courses[0]!,
    second = courses.find(
      (c) => c.data.teachers[0]!.teacherId !== first.data.teachers[0]!.teacherId,
    )!
  const own = service.save(1, { courseId: first.id, ...time }),
    other = service.save(1, { courseId: second.id, ...time, weekday: 2 })
  const role = new RoleService(connection.db, auth).list(1).find((r) => r.code === 'teacher')!
  await new UserService(connection.db, auth).create(1, {
    username: 'timetable.teacher',
    password: 'teacher secure password',
    email: '',
    roleIds: [role.id],
    employeeId: first.data.teachers[0]!.teacherId,
  })
  await auth.login(2, { username: 'timetable.teacher', password: 'teacher secure password' })
  expect(service.list(2, query).items.map((row) => row.id)).toEqual([own.id])
  expect(service.get(2, own.id).id).toBe(own.id)
  expect(() => service.get(2, other.id)).toThrow('ไม่พบตารางเรียน')
  expect(service.list(2, { ...query, courseId: second.id }).total).toBe(0)
  expect(() => service.save(2, { courseId: first.id, ...time })).toThrow('ไม่มีสิทธิ์')
  expect(() => service.list(99, query)).toThrow()
})
it('rolls back slot and audit together and validates same-day times at Main and SQLite', () => {
  const first = courses[0]!
  expect(() => service.save(1, { courseId: first.id, ...time, startTime: '24:00' })).toThrow()
  expect(() => service.save(1, { courseId: first.id, ...time, endTime: '08:00' })).toThrow()
  const slot = service.save(1, { courseId: first.id, ...time })
  expect(() =>
    connection.sqlite.prepare('UPDATE timetable SET weekday = 8 WHERE id = ?').run(slot.id),
  ).toThrow('CHECK')
  expect(() =>
    connection.sqlite.prepare('UPDATE timetable SET weekday = 1.5 WHERE id = ?').run(slot.id),
  ).toThrow('CHECK')
  connection.sqlite.exec(
    "CREATE TRIGGER reject_timetable_audit BEFORE INSERT ON audit_log BEGIN SELECT RAISE(ABORT,'reject'); END",
  )
  expect(() => service.save(1, { courseId: first.id, ...time, weekday: 2 })).toThrow()
  expect(() =>
    service.save(1, {
      courseId: first.id,
      ...time,
      id: slot.id,
      expectedUpdatedAt: slot.updatedAt,
      active: false,
    }),
  ).toThrow()
  expect(service.list(1, query).total).toBe(1)
  expect(service.get(1, slot.id).updatedAt).toBe(slot.updatedAt)
})
it('uses actual weekdays when term ranges intersect', () => {
  expect(occursOnWeekday('2026-06-01', '2026-06-01', 1)).toBe(true)
  expect(occursOnWeekday('2026-06-02', '2026-06-05', 1)).toBe(false)
  expect(occursOnWeekday('2026-06-01', '2026-06-07', 7)).toBe(true)
})
it('detects shared teachers across different academic years, not only within a semester ID', () => {
  const first = courses[0]!
  service.save(1, { courseId: first.id, ...time })
  const year = academics.save(1, {
    kind: 'year',
    data: {
      name: 'ปีทับซ้อน',
      startDate: '2026-06-01',
      endDate: '2026-06-30',
      active: true,
      isCurrent: false,
    },
  })
  const term = academics.save(1, {
    kind: 'semester',
    data: {
      name: 'ภาคเรียนทับซ้อน',
      academicYearId: year.id,
      termNo: 1,
      startDate: '2026-06-01',
      endDate: '2026-06-30',
      active: true,
      isCurrent: false,
    },
  })
  const oldRoom = academics.get(1, 'classroom', { id: first.data.classroomId })
  if (oldRoom.kind !== 'classroom') throw Error('room')
  const room = academics.save(1, {
    kind: 'classroom',
    data: { ...oldRoom.data, academicYearId: year.id },
  })
  const offering = academics.save(1, {
    kind: 'course',
    data: { ...first.data, code: 'PARALLEL', classroomId: room.id, semesterId: term.id },
  })
  expect(() => service.save(1, { courseId: offering.id, ...time })).toThrow('ทับซ้อน')
  service.save(1, { courseId: offering.id, ...time, weekday: 2 })
  expect(service.list(1, { ...query, semesterId: term.id }).total).toBe(1)
})

it('seeds conflict-free weekly demo lessons and rolls the whole seed back on failure', () => {
  connection.sqlite.exec(
    "CREATE TRIGGER reject_seed_timetable BEFORE INSERT ON audit_log WHEN NEW.action = 'timetable.create' AND (SELECT count(*) FROM timetable) > 2 BEGIN SELECT RAISE(ABORT,'reject'); END",
  )
  expect(() => connection.db.transaction(() => seedTimetable(academics, service, 1))).toThrow()
  expect(service.list(1, query).total).toBe(0)
  connection.sqlite.exec('DROP TRIGGER reject_seed_timetable')
  seedTimetable(academics, service, 1)
  expect(service.list(1, query).total).toBe(15)
  expect(new Set(service.list(1, query).items.map((row) => row.courseId)).size).toBe(15)
})
