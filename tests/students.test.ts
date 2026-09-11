import { ExportService } from '../src/main/services/export.service'
import { DashboardService } from '../src/main/services/dashboard.service'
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
import { StudentService } from '../src/main/services/student.service'
import { EnrollmentService } from '../src/main/services/enrollment.service'
import { UserService } from '../src/main/services/user.service'
import { RoleService } from '../src/main/services/role.service'
import { school } from '../src/main/database/schema/school'
import { student, guardian, studentGuardian } from '../src/main/database/schema/student'
import { nextDate, peakOccupancy } from '../src/main/services/enrollment-rules'
import { setupInput } from './fixtures'
import type { StudentData } from '../src/shared/schemas/student'
let folder: string,
  connection: ReturnType<typeof openDatabase>,
  auth: AuthService,
  academics: AcademicService,
  students: StudentService,
  enrollments: EnrollmentService,
  yearId: string,
  roomId: string,
  secondRoom: string
const query = { page: 1, pageSize: 25, search: '' }
const data: StudentData = {
  studentCode: 'STD-001',
  prefix: '',
  firstName: 'สมชาย',
  lastName: 'ใจดี',
  firstNameEn: '',
  lastNameEn: '',
  nickname: 'ชาย',
  nationalId: '',
  birthDate: '2015-01-01',
  gender: 'male',
  phone: '',
  email: '',
  address: '',
  admissionDate: '2026-05-01',
  status: 'studying',
  active: true,
}
beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'school-students-'))
  connection = openDatabase(join(folder, 'school.db'), resolve('src/main/database/migrations'))
  await new SetupService(connection.db).complete(setupInput)
  auth = new AuthService(new AuthRepository(connection.db))
  await auth.login(1, setupInput.admin)
  academics = new AcademicService(connection.db, auth)
  students = new StudentService(connection.db, auth)
  enrollments = new EnrollmentService(connection.db, auth)
  yearId = academics.list(1, 'year', query).items[0]!.id
  const level = academics.save(1, {
    kind: 'level',
    data: { code: 'P1', nameTh: 'ป.1', nameEn: '', levelNo: 1, sortOrder: 1, active: true },
  })
  roomId = academics.save(1, {
    kind: 'classroom',
    data: {
      code: 'P1-1',
      name: 'ป.1/1',
      gradeLevelId: level.id,
      academicYearId: yearId,
      capacity: 1,
      homeroomTeacherId: null,
      active: true,
    },
  }).id
  secondRoom = academics.save(1, {
    kind: 'classroom',
    data: {
      code: 'P1-2',
      name: 'ป.1/2',
      gradeLevelId: level.id,
      academicYearId: yearId,
      capacity: 2,
      homeroomTeacherId: null,
      active: true,
    },
  }).id
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-06-01T00:00:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
  connection.close()
  rmSync(folder, { recursive: true, force: true })
})
function create(code = 'STD-001') {
  return students.save(1, { data: { ...data, studentCode: code }, guardians: [] })
}
it('creates student and guardian atomically, links siblings and archives links rather than deleting people', () => {
  const first = students.save(1, {
    data,
    guardians: [
      {
        data: {
          firstName: 'สมหญิง',
          lastName: 'ใจดี',
          phone: '0811111111',
          email: '',
          address: '',
          occupation: '',
        },
        relationship: 'มารดา',
        isPrimary: true,
      },
    ],
  })
  const second = students.save(1, {
    data: { ...data, studentCode: 'STD-002' },
    guardians: [{ guardianId: first.guardians[0]!.id, relationship: 'มารดา', isPrimary: true }],
  })
  expect(second.guardians[0]!.id).toBe(first.guardians[0]!.id)
  const g = first.guardians[0]!
  const updated = {
    firstName: g.firstName,
    lastName: g.lastName,
    phone: '0822222222',
    email: g.email,
    address: g.address,
    occupation: g.occupation,
  }
  students.updateGuardian(1, { id: g.id, expectedUpdatedAt: g.updatedAt, data: updated })
  expect(students.get(1, second.id).guardians[0]!.phone).toBe('0822222222')
  expect(() =>
    students.updateGuardian(1, { id: g.id, expectedUpdatedAt: g.updatedAt, data: updated }),
  ).toThrow('ข้อมูลถูกเปลี่ยนแล้ว')
  students.save(1, { id: first.id, expectedUpdatedAt: first.updatedAt, data, guardians: [] })
  expect(connection.db.select().from(guardian).all()).toHaveLength(1)
  expect(
    connection.db
      .select()
      .from(studentGuardian)
      .all()
      .filter((row) => !row.active),
  ).toHaveLength(1)
  expect(students.list(1, { ...query, pageSize: 1 }).total).toBe(2)
  expect(students.list(1, { ...query, search: 'ชาย' }).total).toBe(2)
  expect(students.list(1, { ...query, search: '%' }).total).toBe(0)
  expect(() =>
    students.save(1, { id: first.id, expectedUpdatedAt: first.updatedAt, data, guardians: [] }),
  ).toThrow('ข้อมูลถูกเปลี่ยนแล้ว')
  connection.sqlite.exec(
    "CREATE TRIGGER reject_student_audit BEFORE INSERT ON audit_log BEGIN SELECT RAISE(ABORT,'reject'); END",
  )
  expect(() =>
    students.save(1, {
      data: { ...data, studentCode: 'FAIL' },
      guardians: [
        {
          data: {
            firstName: 'ใหม่',
            lastName: 'ใหม่',
            phone: '',
            email: '',
            address: '',
            occupation: '',
          },
          relationship: 'บิดา',
          isPrimary: true,
        },
      ],
    }),
  ).toThrow()
  expect(connection.db.select().from(student).all()).toHaveLength(2)
  expect(connection.db.select().from(guardian).all()).toHaveLength(1)
})
it('reopens an erroneous closure atomically without replacing history and preserves both reasons in audit', async () => {
  const pupil = create(),
    id = enrollments.create(1, {
      studentId: pupil.id,
      academicYearId: yearId,
      classroomId: roomId,
      startDate: '2026-05-01',
    }),
    initial = students.get(1, pupil.id).enrollments[0]!
  enrollments.end(1, {
    id,
    expectedUpdatedAt: initial.updatedAt,
    endDate: '2026-05-15',
    status: 'withdrawn',
    reason: 'mistaken withdrawal',
  })
  const closed = students.get(1, pupil.id).enrollments[0]!,
    input = { id, expectedUpdatedAt: closed.updatedAt, reason: 'verified still attending' }
  expect(() => enrollments.reopen(1, { ...input, expectedUpdatedAt: initial.updatedAt })).toThrow(
    'ถูกเปลี่ยน',
  )
  expect(() => enrollments.reopen(1, { ...input, reason: ' ' })).toThrow()
  expect(() => enrollments.reopen(99, input)).toThrow()
  connection.sqlite.exec(
    "CREATE TRIGGER reject_reopen BEFORE INSERT ON audit_log WHEN NEW.action='enrollment.reopen' BEGIN SELECT RAISE(ABORT,'reject'); END",
  )
  expect(() => enrollments.reopen(1, input)).toThrow()
  expect(students.get(1, pupil.id).enrollments[0]).toEqual(closed)
  connection.sqlite.exec('DROP TRIGGER reject_reopen')
  enrollments.reopen(1, input)
  const reopened = students.get(1, pupil.id).enrollments[0]!
  expect(reopened).toMatchObject({
    id,
    status: 'active',
    endDate: null,
    reason: input.reason,
    history: [{ id: initial.history[0]!.id, startDate: '2026-05-01', endDate: null }],
  })
  expect(reopened.updatedAt > closed.updatedAt).toBe(true)
  expect(() => enrollments.reopen(1, input)).toThrow('ถูกเปลี่ยน')
  expect(() => enrollments.reopen(1, { ...input, expectedUpdatedAt: reopened.updatedAt })).toThrow(
    'ยังไม่สิ้นสุด',
  )
  const audit = connection.sqlite
    .prepare("SELECT old_data,new_data FROM audit_log WHERE action='enrollment.reopen'")
    .get() as { old_data: string; new_data: string }
  expect(JSON.parse(audit.old_data)).toMatchObject({
    status: 'withdrawn',
    endDate: '2026-05-15',
    reason: 'mistaken withdrawal',
  })
  expect(JSON.parse(audit.new_data)).toMatchObject({
    status: 'active',
    endDate: null,
    reason: input.reason,
  })
  connection.close()
  connection = openDatabase(join(folder, 'school.db'), resolve('src/main/database/migrations'))
  auth = new AuthService(new AuthRepository(connection.db))
  await auth.login(1, setupInput.admin)
  expect(new StudentService(connection.db, auth).get(1, pupil.id).enrollments[0]).toEqual(reopened)
})
it('reopens year-end completion without counting the existing seat twice or extending the academic year', async () => {
  const year = academics.get(1, 'year', { id: yearId })
  if (year.kind !== 'year') throw Error('year')
  const end = nextDate(year.data.endDate)
  vi.setSystemTime(new Date(`${end}T00:00:00Z`))
  await auth.login(1, setupInput.admin)
  const pupil = create(),
    id = enrollments.create(1, {
      studentId: pupil.id,
      academicYearId: yearId,
      classroomId: roomId,
      startDate: '2026-05-01',
    }),
    initial = students.get(1, pupil.id).enrollments[0]!
  enrollments.end(1, {
    id,
    expectedUpdatedAt: initial.updatedAt,
    endDate: end,
    status: 'completed',
    reason: 'year-end mistake',
  })
  const closed = students.get(1, pupil.id).enrollments[0]!
  enrollments.reopen(1, { id, expectedUpdatedAt: closed.updatedAt, reason: 'correct completion' })
  expect(students.get(1, pupil.id)).toMatchObject({
    classroomName: null,
    enrollments: [{ status: 'active', history: [{ endDate: null }] }],
  })
})
it('reopening checks future reservations, active students/rooms and school ownership', () => {
  const pupil = create(),
    id = enrollments.create(1, {
      studentId: pupil.id,
      academicYearId: yearId,
      classroomId: roomId,
      startDate: '2026-05-01',
    }),
    initial = students.get(1, pupil.id).enrollments[0]!
  enrollments.end(1, {
    id,
    expectedUpdatedAt: initial.updatedAt,
    endDate: '2026-05-15',
    status: 'completed',
    reason: 'mistake',
  })
  const closed = students.get(1, pupil.id).enrollments[0]!,
    input = { id, expectedUpdatedAt: closed.updatedAt, reason: 'correction' }
  students.save(1, {
    id: pupil.id,
    expectedUpdatedAt: pupil.updatedAt,
    data: { ...pupil.data, active: false },
    guardians: [],
  })
  expect(() => enrollments.reopen(1, input)).toThrow('กำลังศึกษา')
  const archived = students.get(1, pupil.id)
  students.save(1, {
    id: pupil.id,
    expectedUpdatedAt: archived.updatedAt,
    data: { ...archived.data, active: true },
    guardians: [],
  })
  const room = academics.get(1, 'classroom', { id: roomId })
  if (room.kind !== 'classroom') throw Error('room')
  const inactive = academics.save(1, {
    kind: 'classroom',
    id: roomId,
    expectedUpdatedAt: room.updatedAt,
    data: { ...room.data, active: false },
  })
  expect(() => enrollments.reopen(1, input)).toThrow('ปิดใช้งาน')
  academics.save(1, {
    kind: 'classroom',
    id: roomId,
    expectedUpdatedAt: inactive.updatedAt,
    data: { ...room.data, active: true },
  })
  const future = create('FUTURE')
  enrollments.create(1, {
    studentId: future.id,
    academicYearId: yearId,
    classroomId: roomId,
    startDate: '2026-06-15',
  })
  expect(() => enrollments.reopen(1, input)).toThrow('ห้องเรียนเต็ม')
  const foreign = randomUUID(),
    now = new Date().toISOString()
  connection.sqlite
    .prepare('INSERT INTO school (id,code,name_th,created_at,updated_at) VALUES (?,?,?,?,?)')
    .run(foreign, 'FOREIGN', 'Foreign school', now, now)
  connection.sqlite.prepare('UPDATE student SET school_id=? WHERE id=?').run(foreign, pupil.id)
  expect(() => enrollments.reopen(1, input)).toThrow('ไม่พบการลงทะเบียน')
})
it('corrects the latest transfer date and room atomically while retaining history IDs and audited values', () => {
  const pupil = create(),
    id = enrollments.create(1, {
      studentId: pupil.id,
      academicYearId: yearId,
      classroomId: roomId,
      startDate: '2026-05-01',
    }),
    initial = students.get(1, pupil.id).enrollments[0]!
  enrollments.transfer(1, {
    id,
    expectedUpdatedAt: initial.updatedAt,
    classroomId: secondRoom,
    startDate: '2026-05-15',
    reason: 'original move',
  })
  const moved = students.get(1, pupil.id).enrollments[0]!,
    input = {
      id,
      expectedUpdatedAt: moved.updatedAt,
      historyId: moved.history[1]!.id,
      classroomId: secondRoom,
      startDate: '2026-05-10',
      reason: 'correct date',
    }
  expect(() =>
    enrollments.correctTransfer(1, { ...input, historyId: moved.history[0]!.id }),
  ).toThrow('ประวัติก่อนหน้า')
  expect(() => enrollments.correctTransfer(1, { ...input, classroomId: roomId })).toThrow(
    'ต่างจากห้องก่อนหน้า',
  )
  expect(() => enrollments.correctTransfer(1, { ...input, startDate: '2026-05-01' })).toThrow(
    'หลังวันเริ่มต้น',
  )
  expect(() => enrollments.correctTransfer(1, { ...input, reason: '' })).toThrow()
  expect(() => enrollments.correctTransfer(99, input)).toThrow()
  connection.sqlite.exec(
    "CREATE TRIGGER reject_correction BEFORE INSERT ON audit_log WHEN NEW.action='enrollment.correct-transfer' BEGIN SELECT RAISE(ABORT,'reject'); END",
  )
  expect(() => enrollments.correctTransfer(1, input)).toThrow()
  expect(students.get(1, pupil.id).enrollments[0]).toEqual(moved)
  connection.sqlite.exec('DROP TRIGGER reject_correction')
  enrollments.correctTransfer(1, input)
  const corrected = students.get(1, pupil.id).enrollments[0]!
  expect(corrected.history.map((h) => h.id)).toEqual(moved.history.map((h) => h.id))
  expect(corrected.history).toMatchObject([
    { endDate: '2026-05-10' },
    { startDate: '2026-05-10', reason: 'correct date' },
  ])
  expect(() => enrollments.correctTransfer(1, input)).toThrow('ถูกเปลี่ยน')
  const room = academics.get(1, 'classroom', { id: secondRoom })
  if (room.kind !== 'classroom') throw Error('room')
  const third = academics.save(1, {
    kind: 'classroom',
    data: { ...room.data, code: 'P1-3', name: 'ป.1/3' },
  })
  enrollments.correctTransfer(1, {
    ...input,
    expectedUpdatedAt: corrected.updatedAt,
    classroomId: third.id,
    reason: 'correct room',
  })
  expect(students.get(1, pupil.id).classroomName).toBe('ป.1/3')
  const rows = connection.sqlite
    .prepare(
      "SELECT old_data,new_data FROM audit_log WHERE action='enrollment.correct-transfer' ORDER BY created_at,id",
    )
    .all() as { old_data: string; new_data: string }[]
  expect(rows).toHaveLength(2)
  expect(rows.some((row) => JSON.parse(row.old_data).transfer.reason === 'original move')).toBe(
    true,
  )
  expect(rows.some((row) => JSON.parse(row.new_data).transfer.classroomId === third.id)).toBe(true)
  const latest = students.get(1, pupil.id).enrollments[0]!
  enrollments.end(1, {
    id,
    expectedUpdatedAt: latest.updatedAt,
    endDate: '2026-05-20',
    status: 'withdrawn',
    reason: 'ended',
  })
  const closed = students.get(1, pupil.id).enrollments[0]!
  const inactiveRoom = academics.get(1, 'classroom', { id: secondRoom })
  if (inactiveRoom.kind !== 'classroom') throw Error('room')
  academics.save(1, {
    kind: 'classroom',
    id: secondRoom,
    expectedUpdatedAt: inactiveRoom.updatedAt,
    data: { ...inactiveRoom.data, active: false },
  })
  const nextYear = academics.save(1, {
    kind: 'year',
    data: {
      name: '2570',
      startDate: '2027-05-01',
      endDate: '2028-04-30',
      isCurrent: true,
      active: true,
    },
  })
  academics.save(1, {
    kind: 'semester',
    data: {
      academicYearId: nextYear.id,
      name: 'ภาคเรียนใหม่',
      termNo: 1,
      startDate: '2027-05-01',
      endDate: '2027-10-31',
      isCurrent: true,
      active: true,
    },
  })
  for (const item of academics.list(1, 'classroom', query).items)
    if (item.kind === 'classroom' && item.data.academicYearId === yearId && item.data.active)
      academics.save(1, {
        kind: 'classroom',
        id: item.id,
        expectedUpdatedAt: item.updatedAt,
        data: { ...item.data, active: false },
      })
  for (const item of academics.list(1, 'semester', query).items)
    if (item.kind === 'semester' && item.data.academicYearId === yearId)
      academics.save(1, {
        kind: 'semester',
        id: item.id,
        expectedUpdatedAt: item.updatedAt,
        data: { ...item.data, isCurrent: false, active: false },
      })
  const year = academics.get(1, 'year', { id: yearId })
  if (year.kind !== 'year') throw Error('year')
  academics.save(1, {
    kind: 'year',
    id: yearId,
    expectedUpdatedAt: year.updatedAt,
    data: { ...year.data, isCurrent: false, active: false },
  })
  enrollments.correctTransfer(1, {
    ...input,
    expectedUpdatedAt: closed.updatedAt,
    startDate: '2026-05-12',
  })
  expect(students.get(1, pupil.id).enrollments[0]).toMatchObject({
    status: 'withdrawn',
    endDate: '2026-05-20',
    reason: 'ended',
    history: [
      { endDate: '2026-05-12' },
      { startDate: '2026-05-12', endDate: '2026-05-20', classroomId: secondRoom },
    ],
  })
})
it('corrects an older transfer of an archived student without changing later history or closure, and bounds capacity to that interval', () => {
  const room = academics.get(1, 'classroom', { id: secondRoom })
  if (room.kind !== 'classroom') throw Error('room')
  academics.save(1, {
    kind: 'classroom',
    id: secondRoom,
    expectedUpdatedAt: room.updatedAt,
    data: { ...room.data, capacity: 1 },
  })
  const pupil = create(),
    id = enrollments.create(1, {
      studentId: pupil.id,
      academicYearId: yearId,
      classroomId: roomId,
      startDate: '2026-05-01',
    })
  enrollments.transfer(1, {
    id,
    expectedUpdatedAt: students.get(1, pupil.id).enrollments[0]!.updatedAt,
    classroomId: secondRoom,
    startDate: '2026-05-10',
    reason: 'first move',
  })
  enrollments.transfer(1, {
    id,
    expectedUpdatedAt: students.get(1, pupil.id).enrollments[0]!.updatedAt,
    classroomId: roomId,
    startDate: '2026-05-20',
    reason: 'second move',
  })
  enrollments.end(1, {
    id,
    expectedUpdatedAt: students.get(1, pupil.id).enrollments[0]!.updatedAt,
    endDate: '2026-05-25',
    status: 'withdrawn',
    reason: 'left school',
  })
  students.save(1, {
    id: pupil.id,
    expectedUpdatedAt: pupil.updatedAt,
    data: { ...pupil.data, active: false },
    guardians: [],
  })
  const other = create('OTHER')
  enrollments.create(1, {
    studentId: other.id,
    academicYearId: yearId,
    classroomId: secondRoom,
    startDate: '2026-05-20',
  })
  const before = students.get(1, pupil.id).enrollments[0]!,
    input = {
      id,
      expectedUpdatedAt: before.updatedAt,
      historyId: before.history[1]!.id,
      classroomId: secondRoom,
      startDate: '2026-05-12',
      reason: 'correct old move',
    }
  expect(() => enrollments.correctTransfer(1, { ...input, startDate: '2026-05-20' })).toThrow(
    'ก่อนการย้ายถัดไป',
  )
  expect(() => enrollments.correctTransfer(1, { ...input, historyId: randomUUID() })).toThrow(
    'ไม่พบประวัติ',
  )
  expect(() =>
    enrollments.correctTransfer(1, { ...input, historyId: before.history[0]!.id }),
  ).toThrow('ประวัติก่อนหน้า')
  connection.sqlite.exec(
    "CREATE TRIGGER reject_old_correction BEFORE INSERT ON audit_log WHEN NEW.action='enrollment.correct-transfer' BEGIN SELECT RAISE(ABORT,'reject'); END",
  )
  expect(() => enrollments.correctTransfer(1, input)).toThrow()
  expect(students.get(1, pupil.id).enrollments[0]).toEqual(before)
  connection.sqlite.exec('DROP TRIGGER reject_old_correction')
  enrollments.correctTransfer(1, input)
  const after = students.get(1, pupil.id).enrollments[0]!
  expect(after).toMatchObject({ status: 'withdrawn', endDate: '2026-05-25', reason: 'left school' })
  expect(after.history[2]).toEqual(before.history[2])
  expect(after.history.map((h) => h.id)).toEqual(before.history.map((h) => h.id))
  expect(after.history[0]!.endDate).toBe('2026-05-12')
  expect(after.history[1]!.endDate).toBe('2026-05-20')
  expect(() => enrollments.correctTransfer(1, input)).toThrow('ถูกเปลี่ยน')
  const foreign = randomUUID(),
    now = new Date().toISOString()
  connection.sqlite
    .prepare('INSERT INTO school (id,code,name_th,created_at,updated_at) VALUES (?,?,?,?,?)')
    .run(foreign, 'FOREIGN', 'Foreign school', now, now)
  connection.sqlite.prepare('UPDATE student SET school_id=? WHERE id=?').run(foreign, pupil.id)
  expect(() =>
    enrollments.correctTransfer(1, {
      ...input,
      expectedUpdatedAt: after.updatedAt,
      startDate: '2026-05-13',
    }),
  ).toThrow('ไม่พบการลงทะเบียน')
})
it('checks capacity in both corrected intervals without counting the student twice', () => {
  const room = academics.get(1, 'classroom', { id: secondRoom })
  if (room.kind !== 'classroom') throw Error('room')
  academics.save(1, {
    kind: 'classroom',
    id: secondRoom,
    expectedUpdatedAt: room.updatedAt,
    data: { ...room.data, capacity: 1 },
  })
  const other = create('OTHER'),
    otherId = enrollments.create(1, {
      studentId: other.id,
      academicYearId: yearId,
      classroomId: secondRoom,
      startDate: '2026-05-01',
    })
  enrollments.end(1, {
    id: otherId,
    expectedUpdatedAt: students.get(1, other.id).enrollments[0]!.updatedAt,
    endDate: '2026-05-15',
    status: 'withdrawn',
    reason: 'ended',
  })
  const pupil = create(),
    id = enrollments.create(1, {
      studentId: pupil.id,
      academicYearId: yearId,
      classroomId: roomId,
      startDate: '2026-05-01',
    })
  enrollments.transfer(1, {
    id,
    expectedUpdatedAt: students.get(1, pupil.id).enrollments[0]!.updatedAt,
    classroomId: secondRoom,
    startDate: '2026-05-15',
    reason: 'move',
  })
  const moved = students.get(1, pupil.id).enrollments[0]!,
    input = {
      id,
      expectedUpdatedAt: moved.updatedAt,
      historyId: moved.history[1]!.id,
      classroomId: secondRoom,
      startDate: '2026-05-10',
      reason: 'correction',
    }
  expect(() => enrollments.correctTransfer(1, input)).toThrow('ห้องเรียนเต็ม')
  const inactive = academics.save(1, {
    kind: 'classroom',
    data: { ...room.data, code: 'INACTIVE', name: 'ห้องปิด', active: false },
  })
  expect(() => enrollments.correctTransfer(1, { ...input, classroomId: inactive.id })).toThrow(
    'ปิดใช้งาน',
  )
  const future = create('FUTURE')
  enrollments.create(1, {
    studentId: future.id,
    academicYearId: yearId,
    classroomId: roomId,
    startDate: '2026-05-20',
  })
  expect(() => enrollments.correctTransfer(1, { ...input, startDate: '2026-05-25' })).toThrow(
    'ห้องเรียนเต็ม',
  )
  enrollments.correctTransfer(1, { ...input, startDate: '2026-05-20' })
  expect(students.get(1, pupil.id).enrollments[0]!.history[0]!.endDate).toBe('2026-05-20')
})
it('cancels a transfer atomically, retains the original row and frees its dates for a replacement', () => {
  const pupil = create(),
    id = enrollments.create(1, {
      studentId: pupil.id,
      academicYearId: yearId,
      classroomId: roomId,
      startDate: '2026-05-01',
    })
  enrollments.transfer(1, {
    id,
    expectedUpdatedAt: students.get(1, pupil.id).enrollments[0]!.updatedAt,
    classroomId: secondRoom,
    startDate: '2026-05-10',
    reason: 'mistaken move',
  })
  const before = students.get(1, pupil.id).enrollments[0]!,
    input = {
      id,
      expectedUpdatedAt: before.updatedAt,
      historyId: before.history[1]!.id,
      reason: 'cancel mistake',
    }
  expect(() =>
    enrollments.cancelTransfer(1, { ...input, historyId: before.history[0]!.id }),
  ).toThrow('ประวัติก่อนหน้า')
  expect(() => enrollments.cancelTransfer(1, { ...input, reason: '' })).toThrow()
  expect(() => enrollments.cancelTransfer(99, input)).toThrow()
  connection.sqlite.exec(
    "CREATE TRIGGER reject_cancel_transfer BEFORE INSERT ON audit_log WHEN NEW.action='enrollment.cancel-transfer' BEGIN SELECT RAISE(ABORT,'reject'); END",
  )
  expect(() => enrollments.cancelTransfer(1, input)).toThrow()
  expect(students.get(1, pupil.id).enrollments[0]).toEqual(before)
  connection.sqlite.exec('DROP TRIGGER reject_cancel_transfer')
  enrollments.cancelTransfer(1, input)
  const after = students.get(1, pupil.id).enrollments[0]!
  expect(after.history).toMatchObject([{ id: before.history[0]!.id, endDate: null }])
  expect(after.history).toHaveLength(1)
  expect(after.cancelledHistory[0]).toMatchObject({
    id: input.historyId,
    classroomId: secondRoom,
    startDate: '2026-05-10',
    endDate: null,
    reason: 'mistaken move',
    cancellationReason: input.reason,
  })
  expect(after.cancelledHistory[0]!.cancelledAt).not.toBeNull()
  expect(students.list(1, { ...query, classroomId: roomId }).total).toBe(1)
  expect(students.list(1, { ...query, classroomId: secondRoom }).total).toBe(0)
  expect(() => enrollments.cancelTransfer(1, input)).toThrow('ถูกเปลี่ยน')
  expect(() =>
    enrollments.cancelTransfer(1, { ...input, expectedUpdatedAt: after.updatedAt }),
  ).toThrow('ไม่พบประวัติ')
  const other = create('OTHER')
  enrollments.create(1, {
    studentId: other.id,
    academicYearId: yearId,
    classroomId: secondRoom,
    startDate: '2026-05-10',
  })
  enrollments.transfer(1, {
    id,
    expectedUpdatedAt: after.updatedAt,
    classroomId: secondRoom,
    startDate: '2026-05-10',
    reason: 'replacement',
  })
  const replacement = students.get(1, pupil.id).enrollments[0]!
  expect(replacement.history[1]!.id).not.toBe(input.historyId)
  expect(replacement.cancelledHistory).toHaveLength(1)
  enrollments.end(1, {
    id,
    expectedUpdatedAt: replacement.updatedAt,
    endDate: '2026-06-01',
    status: 'withdrawn',
    reason: 'closed after correction',
  })
  const closed = students.get(1, pupil.id).enrollments[0]!
  expect(new DashboardService(connection.db, auth).summary(1).students).toEqual({
    active: 2,
    enrolled: 1,
  })
  const audit = connection.sqlite
    .prepare("SELECT old_data,new_data FROM audit_log WHERE action='enrollment.cancel-transfer'")
    .get() as { old_data: string; new_data: string }
  expect(JSON.parse(audit.old_data).transfer.id).toBe(input.historyId)
  expect(JSON.parse(audit.new_data).transfer.cancellationReason).toBe(input.reason)
  const foreign = randomUUID(),
    now = new Date().toISOString()
  connection.sqlite
    .prepare('INSERT INTO school (id,code,name_th,created_at,updated_at) VALUES (?,?,?,?,?)')
    .run(foreign, 'FOREIGN', 'Foreign school', now, now)
  connection.sqlite.prepare('UPDATE student SET school_id=? WHERE id=?').run(foreign, pupil.id)
  expect(() =>
    enrollments.cancelTransfer(1, {
      ...input,
      expectedUpdatedAt: closed.updatedAt,
      historyId: replacement.history[1]!.id,
    }),
  ).toThrow('ไม่พบการลงทะเบียน')
  expect(connection.sqlite.pragma('foreign_key_check')).toEqual([])
})
it('cancellation checks reclaimed capacity and preserves a closed enrollment and later transfers', () => {
  const pupil = create(),
    id = enrollments.create(1, {
      studentId: pupil.id,
      academicYearId: yearId,
      classroomId: roomId,
      startDate: '2026-05-01',
    })
  enrollments.transfer(1, {
    id,
    expectedUpdatedAt: students.get(1, pupil.id).enrollments[0]!.updatedAt,
    classroomId: secondRoom,
    startDate: '2026-05-10',
    reason: 'move',
  })
  const before = students.get(1, pupil.id).enrollments[0]!,
    input = {
      id,
      expectedUpdatedAt: before.updatedAt,
      historyId: before.history[1]!.id,
      reason: 'cancel',
    }
  const other = create('OTHER')
  enrollments.create(1, {
    studentId: other.id,
    academicYearId: yearId,
    classroomId: roomId,
    startDate: '2026-05-15',
  })
  expect(() => enrollments.cancelTransfer(1, input)).toThrow('ห้องเรียนเต็ม')
  const room = academics.get(1, 'classroom', { id: roomId })
  if (room.kind !== 'classroom') throw Error('room')
  academics.save(1, {
    kind: 'classroom',
    id: roomId,
    expectedUpdatedAt: room.updatedAt,
    data: { ...room.data, capacity: 2 },
  })
  enrollments.transfer(1, {
    id,
    expectedUpdatedAt: before.updatedAt,
    classroomId: roomId,
    startDate: '2026-05-20',
    reason: 'return',
  })
  enrollments.end(1, {
    id,
    expectedUpdatedAt: students.get(1, pupil.id).enrollments[0]!.updatedAt,
    endDate: '2026-05-25',
    status: 'withdrawn',
    reason: 'closed',
  })
  const closed = students.get(1, pupil.id).enrollments[0]!
  enrollments.cancelTransfer(1, { ...input, expectedUpdatedAt: closed.updatedAt })
  const after = students.get(1, pupil.id).enrollments[0]!
  expect(after.history[1]).toEqual(closed.history[2])
  expect(after.history[0]!.endDate).toBe('2026-05-20')
  expect(after).toMatchObject({ status: 'withdrawn', endDate: '2026-05-25', reason: 'closed' })
  enrollments.cancelTransfer(1, {
    id,
    historyId: after.history[1]!.id,
    expectedUpdatedAt: after.updatedAt,
    reason: 'remove redundant return',
  })
  const final = students.get(1, pupil.id).enrollments[0]!
  expect(final.history).toHaveLength(1)
  expect(final.history[0]!.endDate).toBe('2026-05-25')
  expect(final.cancelledHistory).toHaveLength(2)
})
it('preserves annual enrollment uniqueness and half-open classroom history, including closure', () => {
  const s = create()
  const id = enrollments.create(1, {
    studentId: s.id,
    academicYearId: yearId,
    classroomId: roomId,
    startDate: '2026-05-01',
  })
  expect(() =>
    enrollments.create(1, {
      studentId: s.id,
      academicYearId: yearId,
      classroomId: secondRoom,
      startDate: '2026-05-01',
    }),
  ).toThrow('ลงทะเบียนในปีนี้แล้ว')
  const original = students.get(1, s.id).enrollments[0]!
  enrollments.transfer(1, {
    id,
    expectedUpdatedAt: original.updatedAt,
    classroomId: secondRoom,
    startDate: '2026-05-15',
    reason: 'ย้ายห้อง',
  })
  const current = students.get(1, s.id).enrollments[0]!
  expect(current.history.map((h) => [h.startDate, h.endDate])).toEqual([
    ['2026-05-01', '2026-05-15'],
    ['2026-05-15', null],
  ])
  expect(students.list(1, { ...query, classroomId: roomId }).total).toBe(0)
  expect(students.list(1, { ...query, classroomId: secondRoom }).items[0]!.classroomName).toBe(
    'ป.1/2',
  )
  expect(() =>
    enrollments.transfer(1, {
      id,
      expectedUpdatedAt: original.updatedAt,
      classroomId: roomId,
      startDate: '2026-07-01',
      reason: 'เก่า',
    }),
  ).toThrow('ข้อมูลถูกเปลี่ยนแล้ว')
  expect(() =>
    students.save(1, {
      id: s.id,
      expectedUpdatedAt: s.updatedAt,
      data: { ...data, active: false },
      guardians: [],
    }),
  ).toThrow('สิ้นสุดการลงทะเบียน')
  expect(() =>
    enrollments.end(1, {
      id,
      expectedUpdatedAt: current.updatedAt,
      endDate: '2026-06-02',
      status: 'withdrawn',
      reason: 'future',
    }),
  ).toThrow('ล่วงหน้า')
  enrollments.end(1, {
    id,
    expectedUpdatedAt: current.updatedAt,
    endDate: '2026-06-01',
    status: 'completed',
    reason: 'จบปี',
  })
  expect(students.get(1, s.id).enrollments[0]!.history[1]!.endDate).toBe('2026-06-01')
  expect(() =>
    enrollments.create(1, {
      studentId: s.id,
      academicYearId: yearId,
      classroomId: secondRoom,
      startDate: '2026-05-01',
    }),
  ).toThrow('ลงทะเบียนในปีนี้แล้ว')
})
it('checks date boundaries, cross-school/year links, seat reservations and academic archival guards', () => {
  const first = create(),
    second = create('STD-002')
  enrollments.create(1, {
    studentId: first.id,
    academicYearId: yearId,
    classroomId: roomId,
    startDate: '2026-07-01',
  })
  expect(() =>
    enrollments.create(1, {
      studentId: second.id,
      academicYearId: yearId,
      classroomId: roomId,
      startDate: '2026-06-01',
    }),
  ).toThrow('ห้องเรียนเต็ม')
  expect(() =>
    enrollments.create(1, {
      studentId: second.id,
      academicYearId: yearId,
      classroomId: secondRoom,
      startDate: '2026-04-01',
    }),
  ).toThrow()
  const next = academics.save(1, {
    kind: 'year',
    data: {
      name: '2570',
      startDate: '2027-05-01',
      endDate: '2028-04-30',
      isCurrent: false,
      active: true,
    },
  })
  expect(() =>
    enrollments.create(1, {
      studentId: second.id,
      academicYearId: next.id,
      classroomId: secondRoom,
      startDate: '2027-05-01',
    }),
  ).toThrow('ต้องตรงกัน')
  const room = academics.get(1, 'classroom', { id: roomId })
  if (room.kind !== 'classroom') throw Error('Expected classroom')
  expect(() =>
    academics.save(1, {
      kind: 'classroom',
      id: room.id,
      expectedUpdatedAt: room.updatedAt,
      data: { ...room.data, active: false },
    }),
  ).toThrow('ยังมีนักเรียน')
  const foreign = randomUUID(),
    now = new Date().toISOString()
  connection.db
    .insert(school)
    .values({ id: foreign, code: 'OTHER', nameTh: 'อื่น', createdAt: now, updatedAt: now })
    .run()
  const gid = randomUUID()
  connection.db
    .insert(guardian)
    .values({
      id: gid,
      schoolId: foreign,
      firstName: 'อื่น',
      lastName: 'อื่น',
      createdAt: now,
      updatedAt: now,
    })
    .run()
  expect(() =>
    students.save(1, {
      data: { ...data, studentCode: 'CROSS' },
      guardians: [{ guardianId: gid, relationship: 'บิดา', isPrimary: true }],
    }),
  ).toThrow('ในโรงเรียนนี้')
  expect(students.list(1, query).total).toBe(2)
})
it('calculates peak seats instead of counting every overlapping but nonconcurrent reservation', () => {
  expect(
    peakOccupancy(
      [
        { startDate: '2026-05-01', endDate: '2026-06-01' },
        { startDate: '2026-06-01', endDate: '2026-07-01' },
      ],
      '2026-05-01',
      '2026-07-01',
    ),
  ).toBe(1)
})
it('rolls back both sides of a transfer when audit fails', () => {
  const s = create()
  const id = enrollments.create(1, {
    studentId: s.id,
    academicYearId: yearId,
    classroomId: roomId,
    startDate: '2026-05-01',
  })
  const before = students.get(1, s.id).enrollments[0]!
  connection.sqlite.exec(
    "CREATE TRIGGER reject_transfer_audit BEFORE INSERT ON audit_log BEGIN SELECT RAISE(ABORT,'reject'); END",
  )
  expect(() =>
    enrollments.transfer(1, {
      id,
      expectedUpdatedAt: before.updatedAt,
      classroomId: secondRoom,
      startDate: '2026-06-01',
      reason: 'ย้าย',
    }),
  ).toThrow()
  expect(students.get(1, s.id).enrollments[0]).toEqual(before)
})
it('filters assigned teacher lists and direct IDs while denying writes and guardian enumeration', async () => {
  const teacher = academics.save(1, {
    kind: 'employee',
    data: {
      employeeCode: 'T1',
      prefix: '',
      firstName: 'ครู',
      lastName: 'ตัวอย่าง',
      firstNameEn: '',
      lastNameEn: '',
      phone: '',
      email: '',
      position: '',
      department: '',
      hireDate: null,
      status: 'active',
      active: true,
      teachingRoles: ['teacher', 'homeroom_teacher'],
    },
  })
  const room = academics.get(1, 'classroom', { id: roomId })
  if (room.kind !== 'classroom') throw Error('Expected classroom')
  academics.save(1, {
    kind: 'classroom',
    id: room.id,
    expectedUpdatedAt: room.updatedAt,
    data: { ...room.data, homeroomTeacherId: teacher.id },
  })
  const first = create(),
    second = create('STD-002')
  enrollments.create(1, {
    studentId: first.id,
    academicYearId: yearId,
    classroomId: roomId,
    startDate: '2026-05-01',
  })
  enrollments.create(1, {
    studentId: second.id,
    academicYearId: yearId,
    classroomId: secondRoom,
    startDate: '2026-05-01',
  })
  const role = new RoleService(connection.db, auth)
    .list(1)
    .find((r) => r.code === 'homeroom_teacher')!
  await new UserService(connection.db, auth).create(1, {
    username: 'teacher.student',
    password: 'teacher secure password',
    email: '',
    employeeId: teacher.id,
    roleIds: [role.id],
  })
  await auth.login(2, { username: 'teacher.student', password: 'teacher secure password' })
  expect(students.list(2, query).items.map((s) => s.id)).toEqual([first.id])
  expect(students.get(2, first.id).id).toBe(first.id)
  expect(() => students.get(2, second.id)).toThrow('สิทธิ์เข้าถึง')
  expect(() => students.save(2, { data, guardians: [] })).toThrow('ไม่มีสิทธิ์')
  expect(() => students.guardianReferences(2, query)).toThrow('ไม่มีสิทธิ์')
  const entry = students.get(1, first.id).enrollments[0]!
  expect(() =>
    enrollments.cancelTransfer(2, {
      id: entry.id,
      expectedUpdatedAt: entry.updatedAt,
      historyId: entry.history[0]!.id,
      reason: 'denied',
    }),
  ).toThrow('ไม่มีสิทธิ์')
  expect(() =>
    enrollments.correctTransfer(2, {
      id: entry.id,
      expectedUpdatedAt: entry.updatedAt,
      historyId: entry.history[0]!.id,
      classroomId: secondRoom,
      startDate: '2026-05-20',
      reason: 'denied',
    }),
  ).toThrow('ไม่มีสิทธิ์')
  const existing = students.get(1, first.id).enrollments[0]!
  expect(() =>
    enrollments.reopen(2, {
      id: existing.id,
      expectedUpdatedAt: existing.updatedAt,
      reason: 'denied',
    }),
  ).toThrow('ไม่มีสิทธิ์')
  const exporter = new ExportService(connection.db, auth),
    input = { kind: 'students', format: 'csv', search: '', includeHistory: true } as const
  expect(() => exporter.prepare(2, input)).toThrow('ไม่มีสิทธิ์')
  const roles = new RoleService(connection.db, auth),
    users = new UserService(connection.db, auth)
  roles.save(1, {
    code: 'export_student',
    name: 'Export students',
    grants: [
      { code: 'student.read', scope: 'school' },
      { code: 'student.export', scope: 'assigned' },
    ],
  })
  const account = users.list(1, { ...query, search: 'teacher.student' }).items[0]!,
    extra = roles.list(1).find((r) => r.code === 'export_student')!
  users.update(1, {
    id: account.id,
    expectedUpdatedAt: account.updatedAt,
    email: '',
    active: true,
    roleIds: [extra.id],
  })
  await auth.login(2, { username: 'teacher.student', password: 'teacher secure password' })
  expect(students.list(2, query).total).toBe(2)
  expect(exporter.prepare(2, input).table.rows).toHaveLength(1)
  roles.save(1, {
    id: extra.id,
    code: extra.code,
    name: extra.name,
    expectedUpdatedAt: extra.updatedAt,
    grants: [
      { code: 'student.read', scope: 'assigned' },
      { code: 'student.export', scope: 'school' },
    ],
  })
  await auth.login(2, { username: 'teacher.student', password: 'teacher secure password' })
  const table = exporter.prepare(2, input).table
  expect(table.rows).toHaveLength(1)
  expect(table.rows[0]?.[table.columns.indexOf('studentCode')]).toBe(
    students.get(1, first.id).data.studentCode,
  )
})
