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
import { seedTimetable } from '../scripts/seed-timetable'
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
  try {
    await new SetupService(db.db).complete(setupInput)
    let auth = new AuthService(new AuthRepository(db.db))
    await auth.login(1, setupInput.admin)
    const academics = new AcademicService(db.db, auth),
      timetable = new TimetableService(db.db, auth)
    seedAcademics(academics, 1)
    seedStudents(academics, new StudentService(db.db, auth), new EnrollmentService(db.db, auth), 1)
    seedTimetable(academics, timetable, 1)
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
    expect(db.sqlite.pragma('foreign_keys', { simple: true })).toBe(1)
    expect(db.sqlite.pragma('foreign_key_check')).toEqual([])
    expect(db.sqlite.pragma('integrity_check', { simple: true })).toBe('ok')
    expect(() =>
      db.sqlite.prepare('DELETE FROM attendance_session WHERE id=?').run(ids[0]),
    ).toThrow()
    db.close()
    db = openDatabase(filename, source)
    expect(db.sqlite.prepare('SELECT count(*) AS n FROM attendance_record').get()).toEqual({ n: 2 })
  } finally {
    if (db.sqlite.open) db.close()
    rmSync(directory, { recursive: true, force: true })
  }
})
