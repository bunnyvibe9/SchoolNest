import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { openDatabase } from '../src/main/database/database'
import { SetupService } from '../src/main/services/setup.service'
import { AuthService } from '../src/main/services/auth.service'
import { AuthRepository } from '../src/main/repositories/auth.repository'
import { AcademicService } from '../src/main/services/academic.service'
import { TimetableService } from '../src/main/services/timetable.service'
import { AttendanceService } from '../src/main/services/attendance.service'
import { StudentService } from '../src/main/services/student.service'
import { EnrollmentService } from '../src/main/services/enrollment.service'
import { UserService } from '../src/main/services/user.service'
import { RoleService } from '../src/main/services/role.service'
import { seedAcademics } from '../scripts/seed-academics'
import { seedStudents } from '../scripts/seed-students'
import { setupInput } from './fixtures'
import type { AcademicItem } from '../src/shared/schemas/academic'
import type { TimetableItem, TimetableExceptionSaveInput } from '../src/shared/schemas/timetable'
let directory: string,
  connection: ReturnType<typeof openDatabase>,
  auth: AuthService,
  academics: AcademicService,
  service: TimetableService,
  attendance: AttendanceService,
  courses: Extract<AcademicItem, { kind: 'course' }>[]
const query = { page: 1, pageSize: 100, search: '' },
  date = '2026-06-01',
  time = { weekday: 1, startTime: '09:00', endTime: '10:00', active: true }
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-06-15T05:00:00Z'))
  directory = mkdtempSync(join(tmpdir(), 'school-exceptions-'))
  connection = openDatabase(join(directory, 'school.db'), resolve('src/main/database/migrations'))
  await new SetupService(connection.db).complete(setupInput)
  auth = new AuthService(new AuthRepository(connection.db))
  await auth.login(1, setupInput.admin)
  academics = new AcademicService(connection.db, auth)
  service = new TimetableService(connection.db, auth)
  attendance = new AttendanceService(connection.db, auth)
  seedAcademics(academics, 1)
  courses = academics
    .list(1, 'course', query)
    .items.filter((c): c is Extract<AcademicItem, { kind: 'course' }> => c.kind === 'course')
})
afterEach(() => {
  vi.useRealTimers()
  connection.close()
  rmSync(directory, { recursive: true, force: true })
})
function input(
  slot: TimetableItem,
  extra: Partial<TimetableExceptionSaveInput> = {},
): TimetableExceptionSaveInput {
  return {
    timetableId: slot.id,
    expectedTimetableUpdatedAt: slot.updatedAt,
    date,
    mode: 'cancel',
    startTime: null,
    endTime: null,
    reason: 'school event',
    ...extra,
  }
}
function pupils() {
  seedStudents(
    academics,
    new StudentService(connection.db, auth),
    new EnrollmentService(connection.db, auth),
    1,
  )
}
it('cancels, overrides and restores one date without rewriting attendance snapshots, then restarts', async () => {
  const slot = service.save(1, { courseId: courses[0]!.id, ...time })
  pupils()
  const cancelled = service.saveException(1, input(slot))
  expect(attendance.slots(1, { ...query, date }).total).toBe(0)
  expect(attendance.slots(1, { ...query, date: '2026-06-08' }).total).toBe(1)
  expect(() => attendance.create(1, { timetableId: slot.id, date })).toThrow('งดเรียน')
  expect(() => service.saveException(1, input(slot))).toThrow('ถูกเปลี่ยน')
  const override = service.saveException(
    1,
    input(slot, {
      expectedUpdatedAt: cancelled.updatedAt,
      mode: 'override',
      startTime: '11:00',
      endTime: '12:00',
      reason: 'extra activity',
    }),
  )
  expect(override.id).toBe(cancelled.id)
  expect(override.createdAt).toBe(cancelled.createdAt)
  expect(service.get(1, slot.id)).toMatchObject({ startTime: '09:00', endTime: '10:00' })
  expect(attendance.slots(1, { ...query, date }).items[0]!.label).toContain('11:00–12:00')
  const session = attendance.create(1, { timetableId: slot.id, date })
  expect(session).toMatchObject({
    startTime: '11:00',
    endTime: '12:00',
    creationNote: 'extra activity',
  })
  expect(() =>
    service.saveException(
      1,
      input(slot, { expectedUpdatedAt: override.updatedAt, mode: 'restore' }),
    ),
  ).toThrow('ยกเลิกคาบเช็กชื่อ')
  const saved = attendance.save(1, {
    id: session.id,
    expectedUpdatedAt: session.updatedAt,
    complete: true,
    entries: session.entries.map((entry) => ({
      studentId: entry.studentId,
      status: 'present',
      note: '',
    })),
  })
  expect(() =>
    service.saveException(
      1,
      input(slot, { expectedUpdatedAt: override.updatedAt, mode: 'restore' }),
    ),
  ).toThrow('ยกเลิกคาบเช็กชื่อ')
  attendance.transition(1, {
    id: session.id,
    expectedUpdatedAt: saved.updatedAt,
    action: 'cancel',
    reason: 'correct timetable',
  })
  service.saveException(1, input(slot, { expectedUpdatedAt: override.updatedAt, mode: 'restore' }))
  const replacement = attendance.create(1, { timetableId: slot.id, date })
  expect(replacement.startTime).toBe('09:00')
  expect(attendance.get(1, session.id)).toMatchObject({
    status: 'cancelled',
    startTime: '11:00',
    creationNote: 'extra activity',
  })
  connection.close()
  connection = openDatabase(join(directory, 'school.db'), resolve('src/main/database/migrations'))
  auth = new AuthService(new AuthRepository(connection.db))
  await auth.login(1, setupInput.admin)
  expect(
    new TimetableService(connection.db, auth).exceptions(1, { ...query, timetableId: slot.id })
      .items[0],
  ).toMatchObject({ id: cancelled.id, mode: 'restore' })
  expect(new AttendanceService(connection.db, auth).get(1, session.id).startTime).toBe('11:00')
  expect(connection.sqlite.pragma('foreign_key_check')).toEqual([])
})
it('checks weekly and dated room/teacher conflicts, adjacent periods, and restoration into released time', () => {
  const first = courses[0]!,
    sameRoom = courses.find(
      (c) => c.id !== first.id && c.data.classroomId === first.data.classroomId,
    )!,
    sameTeacher = courses.find(
      (c) =>
        c.data.classroomId !== first.data.classroomId &&
        c.data.teachers[0]!.teacherId === first.data.teachers[0]!.teacherId,
    )!
  const a = service.save(1, { courseId: first.id, ...time }),
    b = service.save(1, { courseId: sameRoom.id, ...time, startTime: '10:00', endTime: '11:00' }),
    c = service.save(1, { courseId: sameTeacher.id, ...time, startTime: '13:00', endTime: '14:00' })
  expect(() =>
    service.saveException(1, input(a, { mode: 'override', startTime: '10:30', endTime: '11:30' })),
  ).toThrow('ทับซ้อน')
  const ae = service.saveException(
    1,
    input(a, { mode: 'override', startTime: '11:00', endTime: '12:00' }),
  )
  expect(() =>
    service.saveException(1, input(b, { mode: 'override', startTime: '11:30', endTime: '12:30' })),
  ).toThrow('ทับซ้อน')
  const be = service.saveException(
    1,
    input(b, { mode: 'override', startTime: '12:00', endTime: '13:00' }),
  )
  expect(() =>
    service.saveException(1, input(c, { mode: 'override', startTime: '11:30', endTime: '12:00' })),
  ).toThrow('ทับซ้อน')
  const cancelled = service.saveException(1, input(a, { expectedUpdatedAt: ae.updatedAt }))
  service.saveException(
    1,
    input(b, {
      expectedUpdatedAt: be.updatedAt,
      mode: 'override',
      startTime: '09:00',
      endTime: '10:00',
    }),
  )
  expect(() =>
    service.saveException(1, input(a, { expectedUpdatedAt: cancelled.updatedAt, mode: 'restore' })),
  ).toThrow('ทับซ้อน')
})
it('rechecks overrides on recurring writes, reactivation and assistant reassignment, and locks the base identity', () => {
  const first = courses[0]!,
    other = courses.find(
      (c) =>
        c.data.classroomId !== first.data.classroomId &&
        c.data.teachers[0]!.teacherId !== first.data.teachers[0]!.teacherId,
    )!
  const a = service.save(1, { courseId: first.id, ...time }),
    b = service.save(1, { courseId: other.id, ...time, startTime: '10:00', endTime: '11:00' })
  service.saveException(1, input(a, { mode: 'override', startTime: '11:00', endTime: '12:00' }))
  service.saveException(1, input(b, { mode: 'override', startTime: '11:30', endTime: '12:30' }))
  expect(() =>
    academics.save(1, {
      kind: 'course',
      id: other.id,
      expectedUpdatedAt: other.updatedAt,
      data: {
        ...other.data,
        teachers: [
          ...other.data.teachers,
          { teacherId: first.data.teachers[0]!.teacherId, role: 'assistant' },
        ],
      },
    }),
  ).toThrow('ทับซ้อน')
  expect(() =>
    service.save(1, { ...time, courseId: first.id, startTime: '11:00', endTime: '12:00' }),
  ).toThrow('ทับซ้อน')
  expect(() =>
    service.save(1, {
      ...time,
      courseId: first.id,
      id: a.id,
      expectedUpdatedAt: a.updatedAt,
      weekday: 2,
    }),
  ).toThrow('ข้อยกเว้น')
  const archived = service.save(1, {
    ...time,
    courseId: first.id,
    id: a.id,
    expectedUpdatedAt: a.updatedAt,
    active: false,
  })
  service.save(1, { ...time, courseId: first.id, startTime: '11:00', endTime: '12:00' })
  expect(() =>
    service.save(1, {
      ...time,
      courseId: first.id,
      id: a.id,
      expectedUpdatedAt: archived.updatedAt,
    }),
  ).toThrow('ทับซ้อน')
  expect(() => service.saveException(1, input(a))).toThrow('ตารางเรียนถูกเปลี่ยน')
})
it('permits cancellation-covered recurring intersections but not an uncovered week or unsafe restore', () => {
  const first = courses[0]!,
    term = academics.get(1, 'semester', { id: first.data.semesterId })
  if (term.kind !== 'semester') throw Error('semester')
  academics.save(1, {
    kind: 'semester',
    id: term.id,
    expectedUpdatedAt: term.updatedAt,
    data: { ...term.data, startDate: date, endDate: '2026-06-08' },
  })
  const a = service.save(1, { courseId: first.id, ...time }),
    one = service.saveException(1, input(a))
  expect(() => service.save(1, { courseId: first.id, ...time })).toThrow('ทับซ้อน')
  service.saveException(1, input(a, { date: '2026-06-08' }))
  service.save(1, { courseId: first.id, ...time })
  expect(() =>
    service.saveException(1, input(a, { expectedUpdatedAt: one.updatedAt, mode: 'restore' })),
  ).toThrow('ทับซ้อน')
})
it('protects live ad-hoc classroom and teacher attendance when planning dated exceptions', () => {
  const first = courses[0]!,
    sameTeacher = courses.find(
      (c) =>
        c.data.classroomId !== first.data.classroomId &&
        c.data.teachers[0]!.teacherId === first.data.teachers[0]!.teacherId,
    )!,
    slot = service.save(1, { courseId: first.id, ...time })
  pupils()
  const session = attendance.create(1, {
    courseId: sameTeacher.id,
    date,
    startTime: '11:00',
    endTime: '12:00',
    creationNote: 'actual lesson',
  })
  expect(() =>
    service.saveException(
      1,
      input(slot, { mode: 'override', startTime: '11:30', endTime: '12:30' }),
    ),
  ).toThrow('คาบเช็กชื่อ')
  attendance.transition(1, {
    id: session.id,
    expectedUpdatedAt: session.updatedAt,
    action: 'cancel',
    reason: 'correction',
  })
  service.saveException(1, input(slot, { mode: 'override', startTime: '11:30', endTime: '12:30' }))
})
it('validates dates, times and optimistic versions, paginates, and rolls back exception writes when audit fails', () => {
  const slot = service.save(1, { courseId: courses[0]!.id, ...time })
  for (const extra of [
    { date: '2026-06-02' },
    { date: '2025-06-02' },
    { mode: 'restore' as const },
    { mode: 'override' as const, startTime: '24:00', endTime: '25:00' },
    { mode: 'override' as const, startTime: '11:00', endTime: '10:00' },
    { startTime: '09:00' },
    { reason: '' },
  ])
    expect(() => service.saveException(1, input(slot, extra))).toThrow()
  const sunday = service.save(1, { courseId: courses[0]!.id, ...time, weekday: 7 })
  service.saveException(
    1,
    input(sunday, { date: '2026-06-07', mode: 'override', startTime: '15:00', endTime: '16:00' }),
  )
  expect(attendance.slots(1, { ...query, date: '2026-06-07' }).items[0]!.label).toContain('อาทิตย์')
  expect(attendance.slots(1, { ...query, date: '2026-06-07' }).items[0]!.label).toContain(
    '15:00–16:00',
  )
  const row = service.saveException(1, input(slot))
  service.saveException(1, input(slot, { date: '2026-06-08', reason: 'next event' }))
  expect(
    service.exceptions(1, { ...query, timetableId: slot.id, pageSize: 1, page: 2 }),
  ).toMatchObject({ total: 2, items: [{ date: '2026-06-08' }] })
  expect(service.exceptions(1, { ...query, timetableId: slot.id, search: 'next' }).total).toBe(1)
  expect(
    service.exceptions(1, { ...query, timetableId: slot.id, date }).items.map((r) => r.id),
  ).toEqual([row.id])
  expect(() =>
    connection.sqlite
      .prepare(
        "UPDATE timetable_exception SET mode='override',start_time='24:00',end_time='25:00' WHERE id=?",
      )
      .run(row.id),
  ).toThrow('CHECK')
  expect(() =>
    connection.sqlite
      .prepare('UPDATE timetable_exception SET timetable_id=? WHERE id=?')
      .run(randomUUID(), row.id),
  ).toThrow('FOREIGN KEY')
  connection.sqlite.exec(
    "CREATE TRIGGER reject_exception_audit BEFORE INSERT ON audit_log WHEN NEW.action='timetable.exception' BEGIN SELECT RAISE(ABORT,'reject'); END",
  )
  expect(() => service.saveException(1, input(slot, { date: '2026-06-15' }))).toThrow()
  expect(() =>
    service.saveException(1, input(slot, { expectedUpdatedAt: row.updatedAt, mode: 'restore' })),
  ).toThrow()
  expect(service.exceptions(1, { ...query, timetableId: slot.id }).total).toBe(2)
  expect(service.exceptions(1, { ...query, timetableId: slot.id, date }).items[0]).toEqual(row)
})
it('scopes exception reads to assigned courses and denies teacher and anonymous writes', async () => {
  const first = courses[0]!,
    other = courses.find(
      (c) => c.data.teachers[0]!.teacherId !== first.data.teachers[0]!.teacherId,
    )!,
    a = service.save(1, { courseId: first.id, ...time }),
    b = service.save(1, { courseId: other.id, ...time, weekday: 2 })
  service.saveException(1, input(a))
  service.saveException(1, input(b, { date: '2026-06-02' }))
  const role = new RoleService(connection.db, auth).list(1).find((r) => r.code === 'teacher')!
  await new UserService(connection.db, auth).create(1, {
    username: 'exception.teacher',
    password: 'teacher secure password',
    email: '',
    roleIds: [role.id],
    employeeId: first.data.teachers[0]!.teacherId,
  })
  await auth.login(2, { username: 'exception.teacher', password: 'teacher secure password' })
  expect(service.exceptions(2, { ...query, timetableId: a.id }).total).toBe(1)
  expect(() => service.exceptions(2, { ...query, timetableId: b.id })).toThrow('ไม่พบตารางเรียน')
  expect(() => service.saveException(2, input(a))).toThrow('ไม่มีสิทธิ์')
  expect(() => service.exceptions(99, { ...query, timetableId: a.id })).toThrow()
  expect(() => service.saveException(99, input(a))).toThrow()
  const foreignSchool = randomUUID(),
    now = new Date().toISOString()
  connection.sqlite
    .prepare('INSERT INTO school (id,code,name_th,created_at,updated_at) VALUES (?,?,?,?,?)')
    .run(foreignSchool, 'FOREIGN', 'Foreign school', now, now)
  connection.sqlite.prepare('UPDATE course SET school_id=? WHERE id=?').run(foreignSchool, first.id)
  expect(() => service.exceptions(1, { ...query, timetableId: a.id })).toThrow('ไม่พบตารางเรียน')
  expect(() => service.saveException(1, input(a))).toThrow('ไม่พบตารางเรียน')
})
