import { expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { openDatabase } from '../src/main/database/database'
import { SetupService } from '../src/main/services/setup.service'
import { AuthService } from '../src/main/services/auth.service'
import { AuthRepository } from '../src/main/repositories/auth.repository'
import { AcademicService } from '../src/main/services/academic.service'
import { StudentService } from '../src/main/services/student.service'
import { EnrollmentService } from '../src/main/services/enrollment.service'
import { TimetableService } from '../src/main/services/timetable.service'
import { AttendanceService } from '../src/main/services/attendance.service'
import { AcademicRepository } from '../src/main/repositories/academic.repository'
import { AttendanceRepository } from '../src/main/repositories/attendance.repository'
import { seedAcademics } from '../scripts/seed-academics'
import { seedStudents } from '../scripts/seed-students'
import { setupInput } from './fixtures'
it('preserves populated attendance and foreign keys while making the timetable optional', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'school-attendance-upgrade-')),
    source = resolve('src/main/database/migrations'),
    old = join(directory, 'old'),
    filename = join(directory, 'school.db')
  mkdirSync(join(old, 'meta'), { recursive: true })
  const journal = JSON.parse(readFileSync(join(source, 'meta/_journal.json'), 'utf8')) as {
    entries: { tag: string }[]
  }
  journal.entries = journal.entries.slice(0, 13)
  writeFileSync(join(old, 'meta/_journal.json'), JSON.stringify(journal))
  for (const e of journal.entries)
    copyFileSync(join(source, `${e.tag}.sql`), join(old, `${e.tag}.sql`))
  let db = openDatabase(filename, old)
  db.sqlite.exec('ALTER TABLE audit_log ADD COLUMN school_id TEXT')
  try {
    // Temporary seed compatibility only; remove these before testing the real legacy upgrade.
    db.sqlite.exec(
      "ALTER TABLE student_classroom_history ADD COLUMN cancelled_at TEXT; ALTER TABLE student_classroom_history ADD COLUMN cancellation_reason TEXT NOT NULL DEFAULT ''",
    )
    await new SetupService(db.db).complete(setupInput)
    let auth = new AuthService(new AuthRepository(db.db))
    await auth.login(1, setupInput.admin)
    const academics = new AcademicService(db.db, auth),
      timetable = new TimetableService(db.db, auth)
    seedAcademics(academics, 1)
    seedStudents(academics, new StudentService(db.db, auth), new EnrollmentService(db.db, auth), 1)
    // Seed the old schema directly; current scheduling services require newer tables.
    const legacyCourse = academics.list(1, 'course', { page: 1, pageSize: 1, search: '' })
        .items[0]!,
      legacyNow = new Date().toISOString()
    db.sqlite
      .prepare(
        'INSERT INTO timetable (id,course_id,weekday,start_time,end_time,active,created_at,updated_at) VALUES (?,?,1,?,?,1,?,?)',
      )
      .run(randomUUID(), legacyCourse.id, '09:00', '10:00', legacyNow, legacyNow)
    const query = { page: 1, pageSize: 100, search: '' },
      slot = timetable.list(1, { ...query, weekday: 1 }).items[0]!,
      course = new AcademicRepository(db.db).course(slot.courseId)!,
      term = new AcademicRepository(db.db).term(course.semesterId)!,
      pupil = new AttendanceRepository(db.db).roster(
        course.schoolId,
        course.classroomId,
        term.academicYearId,
        '2026-06-01',
      )[0]!,
      ids = [randomUUID(), randomUUID()],
      now = new Date().toISOString()
    for (const [index, id] of ids.entries()) {
      db.sqlite
        .prepare(
          'INSERT INTO attendance_session (id,timetable_id,course_id,date,start_time,end_time,label,status,reason,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        )
        .run(
          id,
          slot.id,
          slot.courseId,
          '2026-06-01',
          slot.startTime,
          slot.endTime,
          'legacy snapshot',
          index ? 'cancelled' : 'saved',
          index ? 'old reason' : '',
          now,
          now,
        )
      db.sqlite
        .prepare(
          'INSERT INTO attendance_record (session_id,student_id,enrollment_id,student_code,student_name,status,note) VALUES (?,?,?,?,?,?,?)',
        )
        .run(id, pupil.studentId, pupil.enrollmentId, 'OLD-CODE', 'Old name', 'late', 'keep note')
    }
    const legacyTransfer = randomUUID(),
      otherRoom = academics
        .list(1, 'classroom', query)
        .items.find((r) => r.id !== course.classroomId)!.id
    db.sqlite
      .prepare('UPDATE student_classroom_history SET end_date=? WHERE enrollment_id=?')
      .run('2026-06-02', pupil.enrollmentId)
    db.sqlite
      .prepare(
        'INSERT INTO student_classroom_history (id,enrollment_id,classroom_id,start_date,reason,created_at,updated_at) VALUES (?,?,?,?,?,?,?)',
      )
      .run(legacyTransfer, pupil.enrollmentId, otherRoom, '2026-06-02', 'legacy transfer', now, now)
    db.sqlite.exec(
      'ALTER TABLE student_classroom_history DROP COLUMN cancelled_at; ALTER TABLE student_classroom_history DROP COLUMN cancellation_reason',
    )
    expect(
      (db.sqlite.pragma('table_info(student_classroom_history)') as { name: string }[]).some(
        (c) => c.name === 'cancelled_at',
      ),
    ).toBe(false)
    db.sqlite.exec('ALTER TABLE audit_log DROP COLUMN school_id')
    db.close()
    db = openDatabase(filename, source)
    auth = new AuthService(new AuthRepository(db.db))
    await auth.login(1, setupInput.admin)
    const service = new AttendanceService(db.db, auth)
    for (const [index, id] of ids.entries()) {
      const row = service.get(1, id)
      expect(row).toMatchObject({
        timetableId: slot.id,
        creationNote: '',
        label: 'legacy snapshot',
        status: index ? 'cancelled' : 'saved',
      })
      expect(row.entries[0]).toMatchObject({
        studentCode: 'OLD-CODE',
        studentName: 'Old name',
        status: 'late',
        note: 'keep note',
      })
    }
    const upgradedTimetable = new TimetableService(db.db, auth),
      currentSlot = upgradedTimetable.get(1, slot.id)
    const exception = upgradedTimetable.saveException(1, {
      timetableId: slot.id,
      date: '2026-06-08',
      mode: 'cancel',
      startTime: null,
      endTime: null,
      reason: 'upgrade check',
      expectedTimetableUpdatedAt: currentSlot.updatedAt,
    })
    expect(upgradedTimetable.exceptions(1, { ...query, timetableId: slot.id }).items[0]).toEqual(
      exception,
    )
    const studentService = new StudentService(db.db, auth),
      legacyEnrollment = studentService.get(1, pupil.studentId).enrollments[0]!
    expect(legacyEnrollment.history).toHaveLength(2)
    expect(legacyEnrollment.cancelledHistory).toEqual([])
    new EnrollmentService(db.db, auth).cancelTransfer(1, {
      id: legacyEnrollment.id,
      expectedUpdatedAt: legacyEnrollment.updatedAt,
      historyId: legacyTransfer,
      reason: 'migration cancellation',
    })
    const corrected = studentService.get(1, pupil.studentId).enrollments[0]!
    expect(corrected.history).toHaveLength(1)
    expect(corrected.cancelledHistory[0]).toMatchObject({
      id: legacyTransfer,
      reason: 'legacy transfer',
      cancellationReason: 'migration cancellation',
      startDate: '2026-06-02',
      endDate: null,
    })
    expect(db.sqlite.pragma('foreign_keys', { simple: true })).toBe(1)
    expect(db.sqlite.pragma('foreign_key_check')).toEqual([])
    expect(db.sqlite.pragma('integrity_check', { simple: true })).toBe('ok')
    expect(() =>
      db.sqlite.prepare('DELETE FROM attendance_session WHERE id=?').run(ids[0]),
    ).toThrow()
    db.close()
    db = openDatabase(filename, source)
    expect(db.sqlite.prepare('SELECT count(*) AS n FROM attendance_record').get()).toEqual({ n: 2 })
    expect(
      db.sqlite
        .prepare('SELECT cancellation_reason FROM student_classroom_history WHERE id=?')
        .get(legacyTransfer),
    ).toEqual({ cancellation_reason: 'migration cancellation' })
    expect(db.sqlite.prepare('SELECT id,mode FROM timetable_exception').get()).toEqual({
      id: exception.id,
      mode: 'cancel',
    })
  } finally {
    if (db.sqlite.open) db.close()
    rmSync(directory, { recursive: true, force: true })
  }
})
