import { ExportService } from '../src/main/services/export.service'
import { DashboardService } from '../src/main/services/dashboard.service'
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
import { AssessmentService } from '../src/main/services/assessment.service'
import { ScoresService } from '../src/main/services/scores.service'
import { StudentService } from '../src/main/services/student.service'
import { EnrollmentService } from '../src/main/services/enrollment.service'
import { UserService } from '../src/main/services/user.service'
import { RoleService } from '../src/main/services/role.service'
import { seedAcademics } from '../scripts/seed-academics'
import { seedStudents } from '../scripts/seed-students'
import { GradingService } from '../src/main/services/grading.service'
import { seedScores } from '../scripts/seed-scores'
import { seedAssessments } from '../scripts/seed-assessments'
import { calculateGrade } from '../src/main/services/grade-calculation'
import { defaultGradeRanges } from '../src/main/services/default-grading'
import { setupInput } from './fixtures'
let directory: string,
  connection: ReturnType<typeof openDatabase>,
  auth: AuthService,
  academics: AcademicService,
  assessments: AssessmentService,
  service: ScoresService,
  students: StudentService,
  enrollments: EnrollmentService,
  courseId: string
const query = { page: 1, pageSize: 100, search: '' },
  rosterDate = '2026-06-01'
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-06-15T05:00:00Z'))
  directory = mkdtempSync(join(tmpdir(), 'school-scores-'))
  connection = openDatabase(join(directory, 'school.db'), resolve('src/main/database/migrations'))
  await new SetupService(connection.db).complete(setupInput)
  auth = new AuthService(new AuthRepository(connection.db))
  await auth.login(1, setupInput.admin)
  academics = new AcademicService(connection.db, auth)
  assessments = new AssessmentService(connection.db, auth)
  students = new StudentService(connection.db, auth)
  enrollments = new EnrollmentService(connection.db, auth)
  service = new ScoresService(connection.db, auth)
  seedAcademics(academics, 1)
  seedStudents(academics, students, enrollments, 1)
  seedAssessments(academics, assessments, 1)
  courseId = academics.list(1, 'course', query).items[0]!.id
})
afterEach(() => {
  vi.useRealTimers()
  connection.close()
  rmSync(directory, { recursive: true, force: true })
})
function completed() {
  return service
    .book(1, courseId)
    .assessments.filter((a) => a.active)
    .map((a) => {
      const sheet = service.create(1, { assessmentId: a.id, rosterDate })
      return service.save(1, {
        id: sheet.id,
        expectedUpdatedAt: sheet.updatedAt,
        entries: sheet.entries.map((row, i) => ({
          studentId: row.studentId,
          score: i === 0 ? '0' : (Number(a.maxScore) * 0.8).toFixed(2),
        })),
      })
    })
}
it('requires cancelling affected score sheets before reopening an erroneous enrollment closure', () => {
  const book = service.book(1, courseId),
    first = service.create(1, { assessmentId: book.assessments[0]!.id, rosterDate }),
    pupil = first.entries[0]!,
    record = students.get(1, pupil.studentId).enrollments[0]!
  enrollments.end(1, {
    id: record.id,
    expectedUpdatedAt: record.updatedAt,
    endDate: '2026-06-02',
    status: 'completed',
    reason: 'mistake',
  })
  service.cancel(1, { id: first.id, expectedUpdatedAt: first.updatedAt, reason: 'new roster date' })
  const later = service.create(1, {
      assessmentId: book.assessments[0]!.id,
      rosterDate: '2026-06-03',
    }),
    closed = students.get(1, pupil.studentId).enrollments[0]!,
    input = { id: closed.id, expectedUpdatedAt: closed.updatedAt, reason: 'correct closure' }
  expect(later.entries).toHaveLength(9)
  expect(() => enrollments.reopen(1, input)).toThrow('ใบคะแนน')
  service.cancel(1, {
    id: later.id,
    expectedUpdatedAt: later.updatedAt,
    reason: 'roster correction',
  })
  enrollments.reopen(1, input)
  expect(service.get(1, later.id).entries).toHaveLength(9)
  expect(
    service.create(1, { assessmentId: book.assessments[0]!.id, rosterDate: '2026-06-03' }).entries,
  ).toHaveLength(10)
})
it('protects only score roster dates affected by a transfer correction', () => {
  const book = service.book(1, courseId),
    first = service.create(1, { assessmentId: book.assessments[0]!.id, rosterDate }),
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
  const sameRoom = academics
      .list(1, 'course', query)
      .items.filter(
        (c) =>
          c.kind === 'course' &&
          c.id !== courseId &&
          c.data.classroomId === record.history[0]!.classroomId,
      ),
    affected = service.create(1, {
      assessmentId: service.book(1, sameRoom[0]!.id).assessments[0]!.id,
      rosterDate: '2026-06-03',
    }),
    boundary = service.create(1, {
      assessmentId: service.book(1, sameRoom[1]!.id).assessments[0]!.id,
      rosterDate: '2026-06-04',
    }),
    moved = students.get(1, pupil.studentId).enrollments[0]!,
    input = {
      id: record.id,
      expectedUpdatedAt: moved.updatedAt,
      historyId: moved.history[1]!.id,
      classroomId: room.id,
      startDate: '2026-06-04',
      reason: 'correct date',
    }
  expect(() => enrollments.correctTransfer(1, input)).toThrow('ใบคะแนน')
  service.cancel(1, {
    id: affected.id,
    expectedUpdatedAt: affected.updatedAt,
    reason: 'correct roster',
  })
  enrollments.correctTransfer(1, input)
  expect(service.get(1, first.id).entries).toHaveLength(10)
  expect(service.get(1, affected.id).entries).toHaveLength(9)
  expect(service.get(1, boundary.id).entries).toHaveLength(9)
  expect(
    service.create(1, { assessmentId: affected.assessmentId, rosterDate: '2026-06-03' }).entries,
  ).toHaveLength(10)
})
it('protects affected scores but not the next-interval boundary when correcting a closed historical transfer', () => {
  const first = service.create(1, {
      assessmentId: service.book(1, courseId).assessments[0]!.id,
      rosterDate,
    }),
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
    reason: 'first',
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
    status: 'completed',
    reason: 'closed',
  })
  const offerings = academics
      .list(1, 'course', query)
      .items.filter((r) => r.kind === 'course' && r.data.classroomId === c),
    assessmentId = service.book(1, offerings[0]!.id).assessments[0]!.id,
    target = service.create(1, { assessmentId, rosterDate: '2026-06-03' }),
    boundary = service.create(1, {
      assessmentId: service.book(1, offerings[1]!.id).assessments[0]!.id,
      rosterDate: '2026-06-04',
    }),
    before = students.get(1, pupil.studentId).enrollments[0]!,
    input = {
      id: before.id,
      expectedUpdatedAt: before.updatedAt,
      historyId: before.history[1]!.id,
      classroomId: c,
      startDate: '2026-06-02',
      reason: 'correct room',
    }
  expect(() => enrollments.correctTransfer(1, input)).toThrow('ใบคะแนน')
  service.cancel(1, {
    id: target.id,
    expectedUpdatedAt: target.updatedAt,
    reason: 'correct roster',
  })
  enrollments.correctTransfer(1, input)
  expect(service.get(1, boundary.id)).toEqual(boundary)
  expect(service.get(1, target.id).entries).toHaveLength(10)
  expect(service.create(1, { assessmentId, rosterDate: '2026-06-03' }).entries).toHaveLength(11)
  expect(students.get(1, pupil.studentId).enrollments[0]).toMatchObject({
    status: 'completed',
    endDate: '2026-06-06',
  })
})
it('cancellation protects affected score rosters without invalidating a later unchanged boundary', () => {
  const first = service.create(1, {
      assessmentId: service.book(1, courseId).assessments[0]!.id,
      rosterDate,
    }),
    pupil = first.entries[0]!,
    record = students.get(1, pupil.studentId).enrollments[0]!,
    a = record.history[0]!.classroomId,
    b = academics.list(1, 'classroom', query).items.find((r) => r.id !== a)!.id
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
    status: 'completed',
    reason: 'closed',
  })
  const offerings = academics
      .list(1, 'course', query)
      .items.filter((r) => r.kind === 'course' && r.id !== courseId && r.data.classroomId === a),
    assessmentId = service.book(1, offerings[0]!.id).assessments[0]!.id,
    target = service.create(1, { assessmentId, rosterDate: '2026-06-03' }),
    boundary = service.create(1, {
      assessmentId: service.book(1, offerings[1]!.id).assessments[0]!.id,
      rosterDate: '2026-06-04',
    }),
    before = students.get(1, pupil.studentId).enrollments[0]!,
    input = {
      id: before.id,
      expectedUpdatedAt: before.updatedAt,
      historyId: before.history[1]!.id,
      reason: 'cancel',
    }
  expect(() => enrollments.cancelTransfer(1, input)).toThrow('ใบคะแนน')
  service.cancel(1, {
    id: target.id,
    expectedUpdatedAt: target.updatedAt,
    reason: 'roster correction',
  })
  enrollments.cancelTransfer(1, input)
  expect(service.get(1, boundary.id)).toEqual(boundary)
  expect(service.get(1, target.id).entries).toHaveLength(9)
  expect(service.create(1, { assessmentId, rosterDate: '2026-06-03' }).entries).toHaveLength(10)
})
it('keeps zero distinct from blank and enforces exact rosters, score bounds and stale versions', () => {
  const a = service.book(1, courseId).assessments[0]!,
    sheet = service.create(1, { assessmentId: a.id, rosterDate })
  expect(sheet.entries).toHaveLength(10)
  expect(sheet.entries.every((e) => e.score === null)).toBe(true)
  const entries = sheet.entries.map((e) => ({ studentId: e.studentId, score: '0' })),
    input = { id: sheet.id, expectedUpdatedAt: sheet.updatedAt, entries }
  expect(() => service.save(1, { ...input, entries: entries.slice(1) })).toThrow('รายชื่อ')
  expect(() =>
    service.save(1, {
      ...input,
      entries: entries.map((e, i) => (i ? e : { ...e, studentId: randomUUID() })),
    }),
  ).toThrow('รายชื่อ')
  expect(() =>
    service.save(1, { ...input, entries: entries.map((e) => ({ ...e, score: '20.01' })) }),
  ).toThrow('คะแนนเต็ม')
  expect(() =>
    service.save(1, { ...input, entries: entries.map((e) => ({ ...e, score: '0.001' })) }),
  ).toThrow()
  const saved = service.save(1, input)
  expect(saved.entries[0]!.score).toBe('0.00')
  expect(() => service.save(1, input)).toThrow('ข้อมูลถูกเปลี่ยนแล้ว')
  expect(() => service.preview(1, courseId)).toThrow('ครบทุกรายการ')
})
it('finalizes immutable snapshots, locks writes and preserves prior revisions after reopening', () => {
  const sheets = completed(),
    preview = service.preview(1, courseId)
  expect(preview.snapshot.results[0]).toMatchObject({ percentage: '0.00', grade: 'F' })
  expect(preview.snapshot.results[1]).toMatchObject({
    percentage: '80.00',
    coursePoints: '80.00',
    grade: 'A',
  })
  const id = service.finalize(1, { courseId, fingerprint: preview.fingerprint }),
    a = service.book(1, courseId).assessments[0]!
  expect(new DashboardService(connection.db, auth).summary(1).grades).toEqual({
    courses: 15,
    finalized: 1,
    pending: 14,
  })
  expect(() =>
    assessments.save(1, {
      courseId,
      id: a.id,
      expectedUpdatedAt: a.updatedAt,
      name: a.name,
      description: a.description,
      maxScore: a.maxScore,
      weight: a.weight,
      sortOrder: a.sortOrder,
      active: false,
    }),
  ).toThrow('เปิดแก้ไข')
  const sheet = sheets[0]!,
    input = {
      id: sheet.id,
      expectedUpdatedAt: sheet.updatedAt,
      entries: sheet.entries.map((e) => ({ studentId: e.studentId, score: '1' })),
    }
  expect(() => service.save(1, input)).toThrow('เปิดแก้ไข')
  expect(() =>
    service.cancel(1, { id: sheet.id, expectedUpdatedAt: sheet.updatedAt, reason: 'เปลี่ยน' }),
  ).toThrow('เปิดแก้ไข')
  const offering = academics.get(1, 'course', { id: courseId })
  if (offering.kind !== 'course') throw Error('course')
  expect(() =>
    academics.save(1, {
      kind: 'course',
      id: courseId,
      expectedUpdatedAt: offering.updatedAt,
      data: { ...offering.data, maxScore: 200 },
    }),
  ).toThrow('เปิดแก้ไข')
  expect(
    academics.save(1, {
      kind: 'course',
      id: courseId,
      expectedUpdatedAt: offering.updatedAt,
      data: { ...offering.data, active: false },
    }),
  ).toMatchObject({ data: { active: false } })
  service.reopen(1, { id, reason: 'แก้คะแนนตามหลักฐาน' })
  expect(new DashboardService(connection.db, auth).summary(1).grades).toEqual({
    courses: 14,
    finalized: 0,
    pending: 14,
  })
  service.save(1, input)
  expect(service.revision(1, id)).toEqual(preview.snapshot)
  const next = service.preview(1, courseId),
    nextId = service.finalize(1, { courseId, fingerprint: next.fingerprint })
  expect(nextId).not.toBe(id)
  expect(new DashboardService(connection.db, auth).summary(1).grades).toEqual({
    courses: 14,
    finalized: 0,
    pending: 14,
  })
  const revisions = service.book(1, courseId).revisions
  expect(revisions).toHaveLength(2)
  expect(revisions[1]!.createdAt > revisions[0]!.reopenedAt!).toBe(true)
})
it('projects only one student from immutable revisions and distinguishes reopened from current results', () => {
  const sheets = completed(),
    studentId = sheets[0]!.entries[0]!.studentId
  expect(service.studentHistory(1, { ...query, studentId }).total).toBe(0)
  const preview = service.preview(1, courseId),
    id = service.finalize(1, { courseId, fingerprint: preview.fingerprint })
  const exporter = new ExportService(connection.db, auth),
    exportInput = {
      kind: 'grades',
      format: 'xlsx',
      search: '',
      includeHistory: false,
      from: rosterDate,
      to: rosterDate,
    } as const
  const exported = exporter.prepare(1, exportInput).table
  expect(exported.rows).toHaveLength(10)
  expect(exported.rows[0]?.[exported.columns.indexOf('percentage')]).toBe('0.00')
  const history = service.studentHistory(1, { ...query, studentId })
  expect(history.total).toBe(1)
  expect(history.items[0]).toMatchObject({
    ...preview.snapshot.results[0],
    id,
    courseId,
    label: preview.snapshot.label,
    maxScore: preview.snapshot.maxScore,
    reopenedAt: null,
  })
  expect(history.items[0]).not.toHaveProperty('scores')
  expect(history.items[0]).not.toHaveProperty('results')
  expect(service.studentHistory(1, { ...query, studentId: randomUUID() }).total).toBe(0)
  expect(service.studentHistory(1, { ...query, studentId, search: 'no such course' }).total).toBe(0)
  service.reopen(1, { id, reason: 'correction' })
  expect(exporter.prepare(1, exportInput).table.rows).toHaveLength(0)
  expect(exporter.prepare(1, { ...exportInput, includeHistory: true }).table.rows).toHaveLength(10)
  expect(new DashboardService(connection.db, auth).summary(1).grades).toEqual({
    courses: 15,
    finalized: 0,
    pending: 15,
  })
  expect(service.studentHistory(1, { ...query, studentId, currentOnly: true }).total).toBe(0)
  const next = service.preview(1, courseId),
    nextId = service.finalize(1, { courseId, fingerprint: next.fingerprint })
  const current = service.studentHistory(1, { ...query, studentId, currentOnly: true })
  expect(current.items.map((r) => r.id)).toEqual([nextId])
  expect(exporter.prepare(1, exportInput).table.rows).toHaveLength(10)
  expect(exporter.prepare(1, { ...exportInput, includeHistory: true }).table.rows).toHaveLength(20)
  expect(new DashboardService(connection.db, auth).summary(1).grades).toEqual({
    courses: 15,
    finalized: 1,
    pending: 14,
  })
  const page = service.studentHistory(1, { ...query, studentId, pageSize: 1 })
  expect(page.total).toBe(2)
  expect(page.items.map((r) => r.id)).toEqual([nextId])
  expect(
    service.studentHistory(1, { ...query, studentId, page: 2, pageSize: 1 }).items[0],
  ).toMatchObject({ id, reason: 'correction', percentage: '0.00' })
})
it('rejects stale previews, incomplete scores and incomplete weights', () => {
  const sheets = completed(),
    preview = service.preview(1, courseId),
    sheet = sheets[0]!
  const saved = service.save(1, {
    id: sheet.id,
    expectedUpdatedAt: sheet.updatedAt,
    entries: sheet.entries.map((e) => ({ studentId: e.studentId, score: e.score })),
  })
  expect(() => service.finalize(1, { courseId, fingerprint: preview.fingerprint })).toThrow(
    'ข้อมูลถูกเปลี่ยนแล้ว',
  )
  service.save(1, {
    id: saved.id,
    expectedUpdatedAt: saved.updatedAt,
    entries: saved.entries.map((e, i) => ({ studentId: e.studentId, score: i ? e.score : null })),
  })
  expect(() => service.preview(1, courseId)).toThrow('คะแนนครบ')
})
it('protects dated rosters and assessment maxima, and cancels sheets without deleting scores', () => {
  const a = service.book(1, courseId).assessments[0]!,
    sheet = service.create(1, { assessmentId: a.id, rosterDate }),
    student = students.get(1, sheet.entries[0]!.studentId),
    enrollment = student.enrollments[0]!
  expect(() =>
    enrollments.end(1, {
      id: enrollment.id,
      expectedUpdatedAt: enrollment.updatedAt,
      endDate: rosterDate,
      status: 'withdrawn',
      reason: 'ย้อนหลัง',
    }),
  ).toThrow('ใบคะแนน')
  expect(() =>
    assessments.save(1, {
      courseId,
      id: a.id,
      expectedUpdatedAt: a.updatedAt,
      name: a.name,
      description: a.description,
      maxScore: '10',
      weight: a.weight,
      sortOrder: a.sortOrder,
      active: true,
    }),
  ).toThrow('คะแนนเต็ม')
  const offering = academics.get(1, 'course', { id: courseId })
  if (offering.kind !== 'course') throw Error('course')
  const term = academics.get(1, 'semester', { id: offering.data.semesterId })
  if (term.kind !== 'semester') throw Error('semester')
  expect(() =>
    academics.save(1, {
      kind: 'semester',
      id: term.id,
      expectedUpdatedAt: term.updatedAt,
      data: { ...term.data, endDate: '2026-09-30' },
    }),
  ).toThrow('ใบคะแนน')
  const next = service.book(1, courseId).assessments[1]!
  expect(() => service.create(1, { assessmentId: next.id, rosterDate: '2026-06-02' })).toThrow(
    'วันอ้างอิงเดียวกัน',
  )
  service.cancel(1, { id: sheet.id, expectedUpdatedAt: sheet.updatedAt, reason: 'แก้รายชื่อ' })
  enrollments.end(1, {
    id: enrollment.id,
    expectedUpdatedAt: enrollment.updatedAt,
    endDate: rosterDate,
    status: 'withdrawn',
    reason: 'ย้อนหลัง',
  })
  const replacement = service.create(1, { assessmentId: a.id, rosterDate })
  expect(replacement.entries).toHaveLength(9)
  expect(service.get(1, sheet.id).entries).toHaveLength(10)
})
it('filters grade books, sheets and snapshots by assigned courses for both reads and writes', async () => {
  const sheets = completed(),
    preview = service.preview(1, courseId),
    id = service.finalize(1, { courseId, fingerprint: preview.fingerprint }),
    offering = academics.get(1, 'course', { id: courseId })
  if (offering.kind !== 'course') throw Error('course')
  const other = academics
    .list(1, 'course', query)
    .items.find(
      (row) =>
        row.kind === 'course' &&
        row.data.teachers[0]!.teacherId !== offering.data.teachers[0]!.teacherId,
    )!
  if (other.kind !== 'course') throw Error('course')
  const role = new RoleService(connection.db, auth).list(1).find((r) => r.code === 'teacher')!
  await new UserService(connection.db, auth).create(1, {
    username: 'other.grader',
    password: 'other grader password',
    email: '',
    roleIds: [role.id],
    employeeId: other.data.teachers[0]!.teacherId,
  })
  await auth.login(2, { username: 'other.grader', password: 'other grader password' })
  expect(() => service.book(2, courseId)).toThrow('ไม่พบรายวิชา')
  expect(() => service.get(2, sheets[0]!.id)).toThrow('ไม่พบรายวิชา')
  expect(() => service.revision(2, id)).toThrow('ไม่พบรายวิชา')
  expect(
    service.studentHistory(2, { ...query, studentId: sheets[0]!.entries[0]!.studentId }).total,
  ).toBe(0)
  expect(() =>
    service.studentHistory(99, { ...query, studentId: sheets[0]!.entries[0]!.studentId }),
  ).toThrow()
  expect(() =>
    service.save(2, {
      id: sheets[0]!.id,
      expectedUpdatedAt: sheets[0]!.updatedAt,
      entries: sheets[0]!.entries.map((row) => ({ studentId: row.studentId, score: '0' })),
    }),
  ).toThrow('ไม่พบรายวิชา')
  expect(() => service.create(2, { assessmentId: sheets[0]!.assessmentId, rosterDate })).toThrow(
    'ไม่พบรายวิชา',
  )
  expect(() => service.finalize(2, { courseId, fingerprint: preview.fingerprint })).toThrow(
    'ไม่พบรายวิชา',
  )
  expect(() => service.reopen(2, { id, reason: 'ห้าม' })).toThrow('ไม่พบรายวิชา')
  expect(() => service.preview(99, courseId)).toThrow()
  const roles = new RoleService(connection.db, auth),
    users = new UserService(connection.db, auth)
  roles.save(1, {
    code: 'export_grade',
    name: 'Export grade',
    grants: [
      { code: 'grade.read', scope: 'school' },
      { code: 'grade.export', scope: 'assigned' },
    ],
  })
  const account = users.list(1, { ...query, search: 'other.grader' }).items[0]!
  users.update(1, {
    id: account.id,
    expectedUpdatedAt: account.updatedAt,
    email: '',
    active: true,
    roleIds: [...account.roleIds, roles.list(1).find((r) => r.code === 'export_grade')!.id],
  })
  await auth.login(2, { username: 'other.grader', password: 'other grader password' })
  expect(
    new ExportService(connection.db, auth).prepare(2, {
      kind: 'grades',
      format: 'csv',
      search: '',
      includeHistory: true,
    }).table.rows,
  ).toHaveLength(0)
})
it('rolls back sheet, score, finalize and reopen writes when audits fail', () => {
  const sheets = completed(),
    preview = service.preview(1, courseId),
    sheet = sheets[0]!
  connection.sqlite.exec(
    "CREATE TRIGGER reject_grade_audit BEFORE INSERT ON audit_log BEGIN SELECT RAISE(ABORT,'reject'); END",
  )
  expect(() =>
    service.save(1, {
      id: sheet.id,
      expectedUpdatedAt: sheet.updatedAt,
      entries: sheet.entries.map((e) => ({ studentId: e.studentId, score: '1' })),
    }),
  ).toThrow()
  expect(service.get(1, sheet.id)).toEqual(sheet)
  expect(() =>
    service.cancel(1, { id: sheet.id, expectedUpdatedAt: sheet.updatedAt, reason: 'rollback' }),
  ).toThrow()
  expect(service.get(1, sheet.id)).toEqual(sheet)
  const other = academics.list(1, 'course', query).items[1]!,
    definition = service.book(1, other.id).assessments[0]!
  expect(() => service.create(1, { assessmentId: definition.id, rosterDate })).toThrow()
  expect(service.book(1, other.id).sheets).toHaveLength(0)
  expect(() => service.finalize(1, { courseId, fingerprint: preview.fingerprint })).toThrow()
  expect(service.book(1, courseId).revisions).toHaveLength(0)
  connection.sqlite.exec('DROP TRIGGER reject_grade_audit')
  const id = service.finalize(1, { courseId, fingerprint: preview.fingerprint })
  connection.sqlite.exec(
    "CREATE TRIGGER reject_grade_audit BEFORE INSERT ON audit_log BEGIN SELECT RAISE(ABORT,'reject'); END",
  )
  expect(() => service.reopen(1, { id, reason: 'แก้ไข' })).toThrow()
  expect(service.book(1, courseId).revisions[0]!.reopenedAt).toBeNull()
})
it('locks shared grading schemes until reopening and invalidates previews after range edits', () => {
  const grading = new GradingService(connection.db, auth),
    offering = academics.get(1, 'course', { id: courseId })
  if (offering.kind !== 'course') throw Error('course')
  const scheme = grading.get(1, offering.data.gradingSchemeId),
    input = {
      id: scheme.id,
      expectedUpdatedAt: scheme.updatedAt,
      name: scheme.name,
      description: scheme.description,
      active: scheme.active,
      ranges: scheme.ranges,
    }
  expect(() => grading.save(1, { ...input, active: false })).toThrow('ปิดรายวิชา')
  completed()
  const preview = service.preview(1, courseId),
    revision = service.finalize(1, { courseId, fingerprint: preview.fingerprint })
  expect(grading.get(1, scheme.id).locked).toBe(true)
  expect(() => grading.save(1, input)).toThrow('สรุปแล้ว')
  service.reopen(1, { id: revision, reason: 'เปลี่ยนเกณฑ์' })
  const before = service.preview(1, courseId)
  grading.save(1, { ...input, ranges: scheme.ranges.map((row) => ({ ...row, gradePoint: '0' })) })
  expect(() => service.finalize(1, { courseId, fingerprint: before.fingerprint })).toThrow(
    'ข้อมูลถูกเปลี่ยน',
  )
  expect(service.revision(1, revision)).toEqual(preview.snapshot)
  expect(service.preview(1, courseId).snapshot.results[1]!.gradePoint).toBe('0.00')
})
it('seeds scored sheets and a finalized result atomically through services', () => {
  connection.sqlite.exec(
    "CREATE TRIGGER reject_grade_seed BEFORE INSERT ON audit_log WHEN NEW.action='grade.finalize' BEGIN SELECT RAISE(ABORT,'reject'); END",
  )
  expect(() => connection.db.transaction(() => seedScores(academics, service, 1))).toThrow()
  expect(service.book(1, courseId).sheets).toHaveLength(0)
  connection.sqlite.exec('DROP TRIGGER reject_grade_seed')
  expect(connection.db.transaction(() => seedScores(academics, service, 1))).toEqual({
    sheets: 45,
    finalized: 1,
  })
  expect(service.book(1, courseId).revisions).toHaveLength(1)
  expect(connection.sqlite.pragma('foreign_key_check')).toEqual([])
  expect(connection.sqlite.pragma('integrity_check', { simple: true })).toBe('ok')
})
it('rounds half-up, scales course points and assigns grade boundaries including 100', () => {
  expect(
    calculateGrade([{ score: '2.01', maxScore: '200', weight: '100' }], '50', defaultGradeRanges),
  ).toMatchObject({ percentage: '1.01', coursePoints: '0.51' })
  expect(
    calculateGrade([{ score: '80', maxScore: '100', weight: '100' }], '200', defaultGradeRanges),
  ).toMatchObject({ grade: 'A', coursePoints: '160.00' })
  expect(
    calculateGrade([{ score: '100', maxScore: '100', weight: '100' }], '100', defaultGradeRanges)
      .grade,
  ).toBe('A')
  expect(() =>
    calculateGrade([{ score: '10', maxScore: '100', weight: '99' }], '100', defaultGradeRanges),
  ).toThrow('100%')
  expect(() =>
    calculateGrade(
      [{ score: '10', maxScore: '100', weight: '100' }],
      '100',
      defaultGradeRanges.slice(1),
    ),
  ).toThrow('เกณฑ์เกรด')
})
