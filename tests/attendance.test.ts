import { ExportService } from '../src/main/services/export.service'
import { DashboardService } from '../src/main/services/dashboard.service'
import { ScoresService } from '../src/main/services/scores.service'
import { BillingService } from '../src/main/services/billing.service'
import { PaymentService } from '../src/main/services/payment.service'
import { timetable } from '../src/main/database/schema/timetable'
import { seedAttendance } from '../scripts/seed-attendance'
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
import { StudentService } from '../src/main/services/student.service'
import { EnrollmentService } from '../src/main/services/enrollment.service'
import { AttendanceService } from '../src/main/services/attendance.service'
import { UserService } from '../src/main/services/user.service'
import { RoleService } from '../src/main/services/role.service'
import { seedAcademics } from '../scripts/seed-academics'
import { seedStudents } from '../scripts/seed-students'
import { seedTimetable } from '../scripts/seed-timetable'
import { setupInput } from './fixtures'
import type { TimetableItem } from '../src/shared/schemas/timetable'
let directory: string,
  connection: ReturnType<typeof openDatabase>,
  auth: AuthService,
  academics: AcademicService,
  timetables: TimetableService,
  students: StudentService,
  enrollments: EnrollmentService,
  service: AttendanceService,
  slot: TimetableItem
const query = { page: 1, pageSize: 100, search: '' },
  date = '2026-06-01'
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-06-15T05:00:00Z'))
  directory = mkdtempSync(join(tmpdir(), 'school-attendance-'))
  connection = openDatabase(join(directory, 'school.db'), resolve('src/main/database/migrations'))
  await new SetupService(connection.db).complete(setupInput)
  auth = new AuthService(new AuthRepository(connection.db))
  await auth.login(1, setupInput.admin)
  academics = new AcademicService(connection.db, auth)
  timetables = new TimetableService(connection.db, auth)
  students = new StudentService(connection.db, auth)
  enrollments = new EnrollmentService(connection.db, auth)
  service = new AttendanceService(connection.db, auth)
  seedAcademics(academics, 1)
  seedStudents(academics, students, enrollments, 1)
  seedTimetable(academics, timetables, 1)
  slot = timetables.list(1, { ...query, weekday: 1 }).items[0]!
})
afterEach(() => {
  vi.useRealTimers()
  connection.close()
  rmSync(directory, { recursive: true, force: true })
})
it('aggregates dated dashboard membership and today’s per-session marks without cancelled or foreign-school data', () => {
  const dashboard = new DashboardService(connection.db, auth)
  expect(dashboard.summary(1)).toMatchObject({
    date: '2026-06-15',
    students: { active: 30, enrolled: 30 },
    grades: { courses: 15, finalized: 0, pending: 15 },
    attendance: { draft: 0, saved: 0, unmarked: 0 },
    finance: { balance: '0.00' },
  })
  service.create(1, { timetableId: slot.id, date })
  const first = service.create(1, {
    courseId: slot.courseId,
    date: '2026-06-15',
    startTime: '13:00',
    endTime: '14:00',
    creationNote: 'today',
  })
  const marked = service.save(1, {
    id: first.id,
    expectedUpdatedAt: first.updatedAt,
    complete: false,
    entries: first.entries.map((r, i) => ({
      studentId: r.studentId,
      status: (['present', 'absent', 'late', 'excused'] as const)[i] ?? null,
      note: '',
    })),
  })
  expect(dashboard.summary(1).attendance).toEqual({
    draft: 1,
    saved: 0,
    present: 1,
    absent: 1,
    late: 1,
    excused: 1,
    unmarked: 6,
  })
  const second = service.create(1, {
    courseId: slot.courseId,
    date: '2026-06-15',
    startTime: '14:00',
    endTime: '15:00',
    creationNote: 'second lesson',
  })
  service.save(1, {
    id: second.id,
    expectedUpdatedAt: second.updatedAt,
    complete: true,
    entries: second.entries.map((r) => ({ studentId: r.studentId, status: 'present', note: '' })),
  })
  expect(dashboard.summary(1).attendance).toEqual({
    draft: 1,
    saved: 1,
    present: 11,
    absent: 1,
    late: 1,
    excused: 1,
    unmarked: 6,
  })
  service.transition(1, {
    id: marked.id,
    expectedUpdatedAt: marked.updatedAt,
    action: 'cancel',
    reason: 'cancel draft',
  })
  expect(dashboard.summary(1).attendance).toEqual({
    draft: 0,
    saved: 1,
    present: 10,
    absent: 0,
    late: 0,
    excused: 0,
    unmarked: 0,
  })
  const other = students
      .list(1, query)
      .items.find((p) => !first.entries.some((e) => e.studentId === p.id))!,
    record = students.get(1, other.id).enrollments[0]!
  enrollments.end(1, {
    id: record.id,
    expectedUpdatedAt: record.updatedAt,
    endDate: '2026-06-15',
    status: 'withdrawn',
    reason: 'end today',
  })
  expect(dashboard.summary(1).students).toEqual({ active: 30, enrolled: 29 })
  const future = students.save(1, {
    data: { ...students.get(1, other.id).data, studentCode: 'FUTURE', nationalId: '' },
    guardians: [],
  })
  const room = students.get(1, first.entries[0]!.studentId).enrollments[0]!.history[0]!.classroomId
  enrollments.create(1, {
    studentId: future.id,
    academicYearId: record.academicYearId,
    classroomId: room,
    startDate: '2026-06-16',
  })
  expect(dashboard.summary(1).students).toEqual({ active: 31, enrolled: 29 })
  const exporter = new ExportService(connection.db, auth),
    exportInput = {
      kind: 'attendance',
      format: 'csv',
      search: '',
      includeHistory: false,
      from: '2026-06-15',
      to: '2026-06-15',
    } as const
  expect(exporter.prepare(1, exportInput).table.rows).toHaveLength(10)
  const history = exporter.prepare(1, { ...exportInput, includeHistory: true }).table
  expect(history.rows).toHaveLength(20)
  expect(history.rows.filter((r) => r[history.columns.indexOf('mark')] === null)).toHaveLength(6)
  const foreign = randomUUID(),
    now = new Date().toISOString()
  connection.sqlite
    .prepare('INSERT INTO school (id,code,name_th,created_at,updated_at) VALUES (?,?,?,?,?)')
    .run(foreign, 'FOREIGN', 'Foreign', now, now)
  connection.sqlite.prepare('UPDATE course SET school_id=? WHERE id=?').run(foreign, slot.courseId)
  const result = dashboard.summary(1)
  expect(result.attendance).toEqual({
    draft: 0,
    saved: 0,
    present: 0,
    absent: 0,
    late: 0,
    excused: 0,
    unmarked: 0,
  })
  expect(result.grades).toEqual({ courses: 14, finalized: 0, pending: 14 })
  expect(exporter.prepare(1, { ...exportInput, includeHistory: true }).table.rows).toHaveLength(0)
})
it('blocks reopening a closure until affected attendance is cancelled and keeps prior snapshots', () => {
  const first = service.create(1, { timetableId: slot.id, date }),
    pupil = first.entries[0]!,
    record = students.get(1, pupil.studentId).enrollments[0]!
  enrollments.end(1, {
    id: record.id,
    expectedUpdatedAt: record.updatedAt,
    endDate: '2026-06-02',
    status: 'withdrawn',
    reason: 'mistake',
  })
  const closed = students.get(1, pupil.studentId).enrollments[0]!,
    input = { id: closed.id, expectedUpdatedAt: closed.updatedAt, reason: 'still enrolled' }
  const later = service.create(1, {
    courseId: slot.courseId,
    date: '2026-06-03',
    startTime: '15:00',
    endTime: '16:00',
    creationNote: 'lesson',
  })
  expect(later.entries).toHaveLength(9)
  expect(() => enrollments.reopen(1, input)).toThrow('คาบเช็กชื่อ')
  service.transition(1, {
    id: later.id,
    expectedUpdatedAt: later.updatedAt,
    action: 'cancel',
    reason: 'roster correction',
  })
  enrollments.reopen(1, input)
  expect(service.get(1, later.id).entries).toHaveLength(9)
  expect(service.get(1, first.id).entries).toHaveLength(10)
  expect(
    service.create(1, {
      courseId: slot.courseId,
      date: '2026-06-03',
      startTime: '15:00',
      endTime: '16:00',
      creationNote: 'correct roster',
    }).entries,
  ).toHaveLength(10)
})
it('corrects transfer dates only after cancelling affected attendance, leaving boundary snapshots intact', () => {
  const first = service.create(1, { timetableId: slot.id, date }),
    pupil = first.entries[0]!,
    record = students.get(1, pupil.studentId).enrollments[0]!,
    room = academics
      .list(1, 'classroom', query)
      .items.find((r) => r.id !== record.history[0]!.classroomId)!
  enrollments.transfer(1, {
    id: record.id,
    expectedUpdatedAt: record.updatedAt,
    classroomId: room.id,
    startDate: '2026-06-02',
    reason: 'move',
  })
  const moved = students.get(1, pupil.studentId).enrollments[0]!,
    input = {
      id: record.id,
      expectedUpdatedAt: moved.updatedAt,
      historyId: moved.history[1]!.id,
      classroomId: room.id,
      startDate: '2026-06-04',
      reason: 'correct date',
    }
  const affected = service.create(1, {
      courseId: slot.courseId,
      date: '2026-06-03',
      startTime: '15:00',
      endTime: '16:00',
      creationNote: 'affected',
    }),
    boundary = service.create(1, {
      courseId: slot.courseId,
      date: '2026-06-04',
      startTime: '15:00',
      endTime: '16:00',
      creationNote: 'unchanged',
    })
  expect(() => enrollments.correctTransfer(1, input)).toThrow('คาบเช็กชื่อ')
  service.transition(1, {
    id: affected.id,
    expectedUpdatedAt: affected.updatedAt,
    action: 'cancel',
    reason: 'roster correction',
  })
  enrollments.correctTransfer(1, input)
  expect(service.get(1, first.id).entries).toHaveLength(10)
  expect(service.get(1, boundary.id).entries).toHaveLength(9)
  expect(service.get(1, affected.id).entries).toHaveLength(9)
  expect(
    service.create(1, {
      courseId: slot.courseId,
      date: '2026-06-03',
      startTime: '15:00',
      endTime: '16:00',
      creationNote: 'replacement',
    }).entries,
  ).toHaveLength(10)
  const third = academics
      .list(1, 'classroom', query)
      .items.find((r) => r.id !== room.id && r.id !== record.history[0]!.classroomId)!,
    thirdCourse = academics
      .list(1, 'course', query)
      .items.find((c) => c.kind === 'course' && c.data.classroomId === third.id)!
  const targetSnapshot = service.create(1, {
      courseId: thirdCourse.id,
      date: '2026-06-05',
      startTime: '15:00',
      endTime: '16:00',
      creationNote: 'target roster',
    }),
    current = students.get(1, pupil.studentId).enrollments[0]!,
    correction = { ...input, expectedUpdatedAt: current.updatedAt, classroomId: third.id }
  expect(() => enrollments.correctTransfer(1, correction)).toThrow('คาบเช็กชื่อ')
  service.transition(1, {
    id: targetSnapshot.id,
    expectedUpdatedAt: targetSnapshot.updatedAt,
    action: 'cancel',
    reason: 'target correction',
  })
  enrollments.correctTransfer(1, correction)
  expect(service.get(1, targetSnapshot.id).entries).toHaveLength(10)
  expect(
    service.create(1, {
      courseId: thirdCourse.id,
      date: '2026-06-05',
      startTime: '15:00',
      endTime: '16:00',
      creationNote: 'replacement target',
    }).entries,
  ).toHaveLength(11)
})
it('bounds an older closed-enrollment room correction to its end and preserves cancelled rosters', () => {
  const first = service.create(1, { timetableId: slot.id, date }),
    pupil = first.entries[0]!,
    record = students.get(1, pupil.studentId).enrollments[0]!,
    a = record.history[0]!.classroomId,
    rooms = academics.list(1, 'classroom', query).items.filter((r) => r.id !== a),
    b = rooms[0]!.id,
    c = rooms[1]!.id
  enrollments.transfer(1, {
    id: record.id,
    expectedUpdatedAt: record.updatedAt,
    classroomId: b,
    startDate: '2026-06-02',
    reason: 'first move',
  })
  enrollments.transfer(1, {
    id: record.id,
    expectedUpdatedAt: students.get(1, pupil.studentId).enrollments[0]!.updatedAt,
    classroomId: a,
    startDate: '2026-06-04',
    reason: 'return',
  })
  enrollments.end(1, {
    id: record.id,
    expectedUpdatedAt: students.get(1, pupil.studentId).enrollments[0]!.updatedAt,
    endDate: '2026-06-06',
    status: 'withdrawn',
    reason: 'closed',
  })
  const offerings = academics.list(1, 'course', query).items,
    cb = offerings.find((r) => r.kind === 'course' && r.data.classroomId === b)!.id,
    cc = offerings.find((r) => r.kind === 'course' && r.data.classroomId === c)!.id
  const source = service.create(1, {
      courseId: cb,
      date: '2026-06-03',
      startTime: '15:00',
      endTime: '16:00',
      creationNote: 'source',
    }),
    target = service.create(1, {
      courseId: cc,
      date: '2026-06-03',
      startTime: '15:00',
      endTime: '16:00',
      creationNote: 'target',
    }),
    boundary = service.create(1, {
      courseId: cc,
      date: '2026-06-04',
      startTime: '15:00',
      endTime: '16:00',
      creationNote: 'unchanged',
    })
  const before = students.get(1, pupil.studentId).enrollments[0]!,
    input = {
      id: before.id,
      expectedUpdatedAt: before.updatedAt,
      historyId: before.history[1]!.id,
      classroomId: c,
      startDate: '2026-06-02',
      reason: 'correct old room',
    }
  expect(() => enrollments.correctTransfer(1, input)).toThrow('คาบเช็กชื่อ')
  service.transition(1, {
    id: source.id,
    expectedUpdatedAt: source.updatedAt,
    action: 'cancel',
    reason: 'source correction',
  })
  expect(() => enrollments.correctTransfer(1, input)).toThrow('คาบเช็กชื่อ')
  service.transition(1, {
    id: target.id,
    expectedUpdatedAt: target.updatedAt,
    action: 'cancel',
    reason: 'target correction',
  })
  enrollments.correctTransfer(1, input)
  expect(service.get(1, boundary.id)).toEqual(boundary)
  expect(service.get(1, source.id).entries).toHaveLength(11)
  expect(service.get(1, target.id).entries).toHaveLength(10)
  expect(
    service.create(1, {
      courseId: cc,
      date: '2026-06-03',
      startTime: '15:00',
      endTime: '16:00',
      creationNote: 'replacement',
    }).entries,
  ).toHaveLength(11)
  expect(students.get(1, pupil.studentId).enrollments[0]).toMatchObject({
    status: 'withdrawn',
    endDate: '2026-06-06',
    reason: 'closed',
  })
})
it('cancels historical transfers only after affected attendance is cancelled and leaves boundary rosters intact', () => {
  const first = service.create(1, { timetableId: slot.id, date }),
    pupil = first.entries[0]!,
    record = students.get(1, pupil.studentId).enrollments[0]!,
    a = record.history[0]!.classroomId,
    b = academics.list(1, 'classroom', query).items.find((r) => r.id !== a)!.id,
    cb = academics
      .list(1, 'course', query)
      .items.find((r) => r.kind === 'course' && r.data.classroomId === b)!.id
  enrollments.transfer(1, {
    id: record.id,
    expectedUpdatedAt: record.updatedAt,
    classroomId: b,
    startDate: '2026-06-02',
    reason: 'move',
  })
  enrollments.transfer(1, {
    id: record.id,
    expectedUpdatedAt: students.get(1, pupil.studentId).enrollments[0]!.updatedAt,
    classroomId: a,
    startDate: '2026-06-04',
    reason: 'return',
  })
  enrollments.end(1, {
    id: record.id,
    expectedUpdatedAt: students.get(1, pupil.studentId).enrollments[0]!.updatedAt,
    endDate: '2026-06-06',
    status: 'withdrawn',
    reason: 'closed',
  })
  const source = service.create(1, {
      courseId: cb,
      date: '2026-06-03',
      startTime: '15:00',
      endTime: '16:00',
      creationNote: 'source',
    }),
    target = service.create(1, {
      courseId: slot.courseId,
      date: '2026-06-03',
      startTime: '15:00',
      endTime: '16:00',
      creationNote: 'target',
    }),
    boundary = service.create(1, {
      courseId: slot.courseId,
      date: '2026-06-04',
      startTime: '15:00',
      endTime: '16:00',
      creationNote: 'boundary',
    }),
    before = students.get(1, pupil.studentId).enrollments[0]!,
    input = {
      id: before.id,
      expectedUpdatedAt: before.updatedAt,
      historyId: before.history[1]!.id,
      reason: 'cancel old move',
    }
  expect(() => enrollments.cancelTransfer(1, input)).toThrow('คาบเช็กชื่อ')
  service.transition(1, {
    id: target.id,
    expectedUpdatedAt: target.updatedAt,
    action: 'cancel',
    reason: 'roster change',
  })
  expect(() => enrollments.cancelTransfer(1, input)).toThrow('คาบเช็กชื่อ')
  service.transition(1, {
    id: source.id,
    expectedUpdatedAt: source.updatedAt,
    action: 'cancel',
    reason: 'roster change',
  })
  enrollments.cancelTransfer(1, input)
  expect(service.get(1, boundary.id)).toEqual(boundary)
  expect(
    service.create(1, {
      courseId: slot.courseId,
      date: '2026-06-03',
      startTime: '15:00',
      endTime: '16:00',
      creationNote: 'replacement',
    }).entries,
  ).toHaveLength(10)
  expect(service.get(1, target.id).entries).toHaveLength(9)
  expect(service.get(1, source.id).entries).toHaveLength(11)
  const after = students.get(1, pupil.studentId).enrollments[0]!
  enrollments.cancelTransfer(1, {
    id: after.id,
    expectedUpdatedAt: after.updatedAt,
    historyId: after.history[1]!.id,
    reason: 'redundant return',
  })
  expect(service.get(1, boundary.id)).toEqual(boundary)
})
it('snapshots the dated roster, keeps unmarked distinct from absent and enforces draft/save/reopen/cancel', () => {
  const session = service.create(1, { timetableId: slot.id, date })
  expect(session.entries).toHaveLength(10)
  expect(session.entries.every((e) => e.status === null)).toBe(true)
  const entries = session.entries.map(({ studentId }, i) => ({
    studentId,
    status: i === 0 ? ('absent' as const) : null,
    note: '',
  }))
  const draft = service.save(1, {
    id: session.id,
    expectedUpdatedAt: session.updatedAt,
    entries,
    complete: false,
  })
  expect(draft.entries[0]!.status).toBe('absent')
  expect(draft.entries[1]!.status).toBeNull()
  const history = service.history(1, { ...query, studentId: draft.entries[0]!.studentId })
  expect(history.total).toBe(1)
  expect(history.items[0]).toMatchObject({
    id: draft.id,
    studentStatus: 'absent',
    studentCode: draft.entries[0]!.studentCode,
  })
  expect(history.items[0]).not.toHaveProperty('entries')
  expect(
    service.history(1, { ...query, studentId: draft.entries[1]!.studentId }).items[0]!
      .studentStatus,
  ).toBeNull()
  expect(
    service.history(1, { ...query, studentId: draft.entries[0]!.studentId, status: 'saved' }).total,
  ).toBe(0)
  expect(service.history(1, { ...query, studentId: randomUUID() }).total).toBe(0)
  expect(() =>
    service.save(1, { id: draft.id, expectedUpdatedAt: draft.updatedAt, entries, complete: true }),
  ).toThrow('ทุกคน')
  const saved = service.save(1, {
    id: draft.id,
    expectedUpdatedAt: draft.updatedAt,
    entries: entries.map((e) => ({ ...e, status: e.status ?? 'present' })),
    complete: true,
  })
  expect(saved.status).toBe('saved')
  expect(() =>
    service.save(1, { id: saved.id, expectedUpdatedAt: saved.updatedAt, entries, complete: false }),
  ).toThrow('เปิดแก้ไข')
  const reopened = service.transition(1, {
    id: saved.id,
    expectedUpdatedAt: saved.updatedAt,
    action: 'reopen',
    reason: 'แก้ไขสถานะตามหลักฐาน',
  })
  expect(reopened.status).toBe('draft')
  const cancelled = service.transition(1, {
    id: reopened.id,
    expectedUpdatedAt: reopened.updatedAt,
    action: 'cancel',
    reason: 'สร้างผิดคาบ',
  })
  expect(cancelled.status).toBe('cancelled')
  expect(cancelled.entries).toEqual(saved.entries)
  expect(() =>
    service.transition(1, {
      id: cancelled.id,
      expectedUpdatedAt: cancelled.updatedAt,
      action: 'reopen',
      reason: 'ลองใหม่',
    }),
  ).toThrow('สถานะคาบเรียน')
  const replacement = service.create(1, { timetableId: slot.id, date })
  expect(replacement.id).not.toBe(session.id)
  expect(service.list(1, query).total).toBe(2)
  const pagedHistory = service.history(1, {
    ...query,
    studentId: session.entries[0]!.studentId,
    pageSize: 1,
  })
  expect(pagedHistory.items).toHaveLength(1)
  expect(pagedHistory.total).toBe(2)
  expect(
    service.history(1, { ...query, studentId: session.entries[0]!.studentId, status: 'cancelled' })
      .items[0]!.studentStatus,
  ).toBe('absent')
})
it('retains names after student edits and protects snapshots against backdated enrollment changes', () => {
  const session = service.create(1, { timetableId: slot.id, date }),
    entry = session.entries[0]!,
    student = students.get(1, entry.studentId),
    enrollment = student.enrollments[0]!
  students.save(1, {
    id: student.id,
    expectedUpdatedAt: student.updatedAt,
    data: { ...student.data, firstName: 'ชื่อใหม่' },
    guardians: student.guardians.map((g) => ({
      guardianId: g.id,
      relationship: g.relationship,
      isPrimary: g.isPrimary,
    })),
  })
  expect(service.get(1, session.id).entries[0]!.studentName).toBe(entry.studentName)
  const room = academics
    .list(1, 'classroom', query)
    .items.find((r) => r.id !== enrollment.history[0]!.classroomId)!
  expect(() =>
    enrollments.transfer(1, {
      id: enrollment.id,
      expectedUpdatedAt: enrollment.updatedAt,
      classroomId: room.id,
      startDate: date,
      reason: 'ย้ายย้อนหลัง',
    }),
  ).toThrow('คาบเช็กชื่อ')
  expect(() =>
    enrollments.end(1, {
      id: enrollment.id,
      expectedUpdatedAt: enrollment.updatedAt,
      endDate: date,
      status: 'withdrawn',
      reason: 'ย้อนหลัง',
    }),
  ).toThrow('คาบเช็กชื่อ')
  enrollments.transfer(1, {
    id: enrollment.id,
    expectedUpdatedAt: enrollment.updatedAt,
    classroomId: room.id,
    startDate: '2026-06-02',
    reason: 'ย้ายหลังคาบเรียน',
  })
  expect(service.get(1, session.id).entries).toHaveLength(10)
  expect(service.create(1, { timetableId: slot.id, date: '2026-06-08' }).entries).toHaveLength(9)
})
it('rejects duplicate, future, off-day and out-of-term sessions, and locks used timetable times', () => {
  service.create(1, { timetableId: slot.id, date })
  expect(() => service.create(1, { timetableId: slot.id, date })).toThrow('มีคาบเช็กชื่อ')
  expect(() => service.create(1, { timetableId: slot.id, date: '2026-06-22' })).toThrow('ล่วงหน้า')
  expect(() => service.create(1, { timetableId: slot.id, date: '2026-06-02' })).toThrow('วันเรียน')
  expect(() => service.create(1, { timetableId: slot.id, date: '2026-04-27' })).toThrow('ภาคเรียน')
  expect(() =>
    timetables.save(1, {
      id: slot.id,
      expectedUpdatedAt: slot.updatedAt,
      courseId: slot.courseId,
      weekday: 2,
      startTime: slot.startTime,
      endTime: slot.endTime,
      active: true,
    }),
  ).toThrow('ประวัติเช็กชื่อ')
})
it('rejects roster injection, missing rows, duplicate IDs, stale versions and malformed statuses', () => {
  const session = service.create(1, { timetableId: slot.id, date }),
    entries = session.entries.map(({ studentId }) => ({
      studentId,
      status: 'present' as const,
      note: '',
    })),
    input = { id: session.id, expectedUpdatedAt: session.updatedAt, complete: true, entries }
  expect(() => service.save(1, { ...input, entries: entries.slice(1) })).toThrow('รายชื่อ')
  expect(() =>
    service.save(1, {
      ...input,
      entries: entries.map((e, i) => (i ? e : { ...e, studentId: randomUUID() })),
    }),
  ).toThrow('รายชื่อ')
  expect(() => service.save(1, { ...input, entries: [...entries, entries[0]!] })).toThrow('ซ้ำ')
  service.save(1, input)
  expect(() => service.save(1, input)).toThrow('ข้อมูลถูกเปลี่ยนแล้ว')
  expect(() =>
    connection.sqlite
      .prepare('UPDATE attendance_record SET status = ? WHERE session_id = ?')
      .run('unmarked-is-absent', session.id),
  ).toThrow('CHECK')
})
it('scopes reads, slot selection and writes to course teachers or the homeroom teacher', async () => {
  const session = service.create(1, { timetableId: slot.id, date }),
    offering = academics.get(1, 'course', { id: slot.courseId })
  if (offering.kind !== 'course') throw Error('course')
  const room = academics.get(1, 'classroom', { id: offering.data.classroomId })
  if (room.kind !== 'classroom') throw Error('room')
  const role = new RoleService(connection.db, auth)
    .list(1)
    .find((r) => r.code === 'homeroom_teacher')!
  await new UserService(connection.db, auth).create(1, {
    username: 'attendance.teacher',
    password: 'attendance teacher password',
    email: '',
    roleIds: [role.id],
    employeeId: room.data.homeroomTeacherId,
  })
  await auth.login(2, { username: 'attendance.teacher', password: 'attendance teacher password' })
  expect(service.get(2, session.id).entries).toHaveLength(10)
  expect(service.slots(2, query).items.some((s) => s.id === slot.id)).toBe(true)
  const foreignSlot = timetables.list(1, { ...query, weekday: 2 }).items.find((s) => {
    const c = academics.get(1, 'course', { id: s.courseId })
    return (
      c.kind === 'course' &&
      !c.data.teachers.some((t) => t.teacherId === room.data.homeroomTeacherId)
    )
  })!
  const other = service.create(1, { timetableId: foreignSlot.id, date: '2026-06-02' })
  expect(() => service.get(2, other.id)).toThrow('ไม่พบคาบเรียน')
  expect(
    service
      .history(2, { ...query, studentId: other.entries[0]!.studentId })
      .items.some((row) => row.id === other.id),
  ).toBe(false)
  expect(
    service
      .history(2, { ...query, studentId: session.entries[0]!.studentId })
      .items.map((row) => row.id),
  ).toContain(session.id)
  expect(() =>
    service.history(99, { ...query, studentId: session.entries[0]!.studentId }),
  ).toThrow()
  expect(service.list(2, query).total).toBe(1)
  expect(() => service.create(2, { timetableId: foreignSlot.id, date: '2026-06-09' })).toThrow(
    'ไม่พบตารางเรียน',
  )
  expect(() =>
    service.transition(2, {
      id: other.id,
      expectedUpdatedAt: other.updatedAt,
      action: 'cancel',
      reason: 'ไม่ใช่งานของฉัน',
    }),
  ).toThrow('ไม่พบคาบเรียน')
  expect(() =>
    service.create(2, {
      courseId: foreignSlot.courseId,
      date: '2026-06-07',
      startTime: '13:00',
      endTime: '14:00',
      creationNote: 'denied',
    }),
  ).toThrow('ไม่พบรายวิชา')
  expect(service.courses(2, query).items.some((c) => c.id === foreignSlot.courseId)).toBe(false)
  expect(
    service.create(2, {
      courseId: slot.courseId,
      date: '2026-06-07',
      startTime: '13:00',
      endTime: '14:00',
      creationNote: 'ชดเชย',
    }).timetableId,
  ).toBeNull()
  expect(() => service.list(99, query)).toThrow()
  expect(() => service.courses(99, query)).toThrow()
  const roles = new RoleService(connection.db, auth),
    users = new UserService(connection.db, auth)
  roles.save(1, {
    code: 'export_attendance',
    name: 'Export attendance',
    grants: [
      { code: 'attendance.read', scope: 'school' },
      { code: 'attendance.export', scope: 'assigned' },
    ],
  })
  const account = users.list(1, { ...query, search: 'attendance.teacher' }).items[0]!
  users.update(1, {
    id: account.id,
    expectedUpdatedAt: account.updatedAt,
    email: '',
    active: true,
    roleIds: [...account.roleIds, roles.list(1).find((r) => r.code === 'export_attendance')!.id],
  })
  await auth.login(2, { username: 'attendance.teacher', password: 'attendance teacher password' })
  const exported = new ExportService(connection.db, auth).prepare(2, {
    kind: 'attendance',
    format: 'csv',
    search: '',
    includeHistory: true,
  }).table
  expect(exported.rows).toHaveLength(20)
  expect(exported.rows.some((r) => r[0] === other.id)).toBe(false)
})
it('rolls back snapshots, marks and transitions when audit insertion fails', () => {
  const session = service.create(1, { timetableId: slot.id, date })
  connection.sqlite.exec(
    "CREATE TRIGGER reject_attendance_audit BEFORE INSERT ON audit_log BEGIN SELECT RAISE(ABORT,'reject'); END",
  )
  expect(() => service.create(1, { timetableId: slot.id, date: '2026-06-08' })).toThrow()
  expect(() =>
    service.create(1, {
      courseId: slot.courseId,
      date: '2026-06-07',
      startTime: '13:00',
      endTime: '14:00',
      creationNote: 'rollback',
    }),
  ).toThrow()
  expect(() =>
    service.save(1, {
      id: session.id,
      expectedUpdatedAt: session.updatedAt,
      complete: true,
      entries: session.entries.map(({ studentId }) => ({ studentId, status: 'present', note: '' })),
    }),
  ).toThrow()
  expect(() =>
    service.transition(1, {
      id: session.id,
      expectedUpdatedAt: session.updatedAt,
      action: 'cancel',
      reason: 'ทดสอบ',
    }),
  ).toThrow()
  expect(service.get(1, session.id)).toEqual(session)
  expect(service.list(1, query).total).toBe(1)
  expect(connection.sqlite.prepare('SELECT count(*) AS n FROM attendance_record').get()).toEqual({
    n: 10,
  })
})

it('seeds saved and unmarked draft attendance using validated services', () => {
  expect(seedAttendance(academics, timetables, service, 1)).toBe(16)
  expect(service.list(1, query).items.filter((row) => row.timetableId === null)).toHaveLength(1)
  expect(service.list(1, { ...query, status: 'draft' }).total).toBe(4)
  const saved = service.list(1, { ...query, status: 'saved' }).items[0]!
  expect(service.get(1, saved.id).entries.every((e) => e.status !== null)).toBe(true)
})

it('requires cancellation before adding a backdated student, then creates a replacement snapshot without erasing history', () => {
  const original = service.create(1, { timetableId: slot.id, date }),
    source = students.get(1, original.entries[0]!.studentId),
    enrollment = source.enrollments[0]!
  const pupil = students.save(1, { data: { ...source.data, studentCode: 'ADDED' }, guardians: [] })
  const input = {
    studentId: pupil.id,
    academicYearId: enrollment.academicYearId,
    classroomId: enrollment.history[0]!.classroomId,
    startDate: '2026-05-01',
  }
  expect(() => enrollments.create(1, input)).toThrow('คาบเช็กชื่อ')
  service.transition(1, {
    id: original.id,
    expectedUpdatedAt: original.updatedAt,
    action: 'cancel',
    reason: 'แก้ไขรายชื่อนักเรียนย้อนหลัง',
  })
  enrollments.create(1, input)
  const replacement = service.create(1, { timetableId: slot.id, date })
  expect(replacement.entries).toHaveLength(11)
  expect(service.get(1, original.id).entries).toEqual(original.entries)
})
it('records off-timetable attendance without weakening overlaps, roster history or academic context', () => {
  connection.db.delete(timetable).run()
  const input = {
      courseId: slot.courseId,
      date: '2026-06-07',
      startTime: '13:00',
      endTime: '14:00',
      creationNote: 'ชดเชยนอกตาราง',
    },
    session = service.create(1, input)
  expect(session.timetableId).toBeNull()
  expect(session.creationNote).toBe(input.creationNote)
  expect(session.entries).toHaveLength(10)
  expect(() => service.create(1, { ...input, startTime: '13:30', endTime: '14:30' })).toThrow(
    'ช่วงเวลานี้',
  )
  expect(service.create(1, { ...input, startTime: '14:00', endTime: '15:00' }).id).not.toBe(
    session.id,
  )
  const offering = academics.get(1, 'course', { id: slot.courseId })
  if (offering.kind !== 'course') throw Error('course')
  const otherRoom = academics
    .list(1, 'classroom', query)
    .items.find((r) => r.id !== offering.data.classroomId)!
  expect(() =>
    academics.save(1, {
      kind: 'course',
      id: offering.id,
      expectedUpdatedAt: offering.updatedAt,
      data: { ...offering.data, classroomId: otherRoom.id },
    }),
  ).toThrow('ประวัติเช็กชื่อ')
  const term = academics.get(1, 'semester', { id: offering.data.semesterId })
  if (term.kind !== 'semester') throw Error('term')
  expect(() =>
    academics.save(1, {
      kind: 'semester',
      id: term.id,
      expectedUpdatedAt: term.updatedAt,
      data: { ...term.data, endDate: '2026-10-30' },
    }),
  ).toThrow('ประวัติเช็กชื่อ')
  const enrolled = students.get(1, session.entries[0]!.studentId).enrollments[0]!
  expect(() =>
    enrollments.end(1, {
      id: enrolled.id,
      expectedUpdatedAt: enrolled.updatedAt,
      endDate: input.date,
      status: 'withdrawn',
      reason: 'backdate',
    }),
  ).toThrow('คาบเช็กชื่อ')
  const saved = service.save(1, {
    id: session.id,
    expectedUpdatedAt: session.updatedAt,
    complete: true,
    entries: session.entries.map((e) => ({ studentId: e.studentId, status: 'present', note: '' })),
  })
  const cancelled = service.transition(1, {
    id: saved.id,
    expectedUpdatedAt: saved.updatedAt,
    action: 'cancel',
    reason: 'ผิดเวลา',
  })
  expect(cancelled.creationNote).toBe(input.creationNote)
  expect(cancelled.entries).toEqual(saved.entries)
  expect(service.create(1, input).id).not.toBe(session.id)
})
it('does not turn student profile access into attendance or finance history access', async () => {
  const session = service.create(1, { timetableId: slot.id, date }),
    roles = new RoleService(connection.db, auth)
  roles.save(1, {
    code: 'profile_reader',
    name: 'Profile reader',
    grants: [{ code: 'student.read', scope: 'school' }],
  })
  await new UserService(connection.db, auth).create(1, {
    username: 'history.reader',
    password: 'history reader test password',
    email: '',
    roleIds: [roles.list(1).find((r) => r.code === 'profile_reader')!.id],
  })
  await auth.login(2, { username: 'history.reader', password: 'history reader test password' })
  const studentId = session.entries[0]!.studentId
  expect(students.get(2, studentId).id).toBe(studentId)
  expect(() => service.history(2, { ...query, studentId })).toThrow()
  expect(() => new BillingService(connection.db, auth).list(2, { ...query, studentId })).toThrow()
  expect(() => new BillingService(connection.db, auth).report(2)).toThrow()
  expect(() => new PaymentService(connection.db, auth).list(2, { ...query, studentId })).toThrow()
  expect(() =>
    new ScoresService(connection.db, auth).studentHistory(2, { ...query, studentId }),
  ).toThrow()
})
it('validates ad-hoc attendance dates, times, creation reasons and scoped course IDs', () => {
  const input = {
    courseId: slot.courseId,
    date: '2026-06-07',
    startTime: '13:00',
    endTime: '14:00',
    creationNote: 'ชดเชย',
  }
  for (const change of [
    { date: '2026-06-16' },
    { date: '2026-04-30' },
    { startTime: '24:00' },
    { endTime: '13:00' },
    { creationNote: ' ' },
    { courseId: randomUUID() },
  ])
    expect(() => service.create(1, { ...input, ...change })).toThrow()
  expect(() => service.create(99, input)).toThrow()
  expect(() => service.create(1, { ...input, timetableId: slot.id })).toThrow()
  expect(service.list(1, query).total).toBe(0)
  const regular = service.create(1, { timetableId: slot.id, date })
  const overlap = { ...input, date, startTime: slot.startTime, endTime: slot.endTime }
  expect(() => service.create(1, overlap)).toThrow('ช่วงเวลานี้')
  service.transition(1, {
    id: regular.id,
    expectedUpdatedAt: regular.updatedAt,
    action: 'cancel',
    reason: 'replacement',
  })
  service.create(1, overlap)
  expect(() => service.create(1, { timetableId: slot.id, date })).toThrow('ช่วงเวลานี้')
})
