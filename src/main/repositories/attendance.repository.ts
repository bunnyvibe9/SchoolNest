import { and, eq, ne, or, sql, lte, gt, gte, lt, isNull, count, getTableColumns } from 'drizzle-orm'
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core'
import type { SchoolDatabase } from '../database/database'
import { attendanceSession, attendanceRecord } from '../database/schema/attendance'
import { weekdays } from '../../shared/schemas/timetable'
import { course, classroom, subject } from '../database/schema/teaching'
import { student, enrollment, classroomHistory } from '../database/schema/student'
import { semester, academicYear } from '../database/schema/academic'
import { timetable, timetableException } from '../database/schema/timetable'
import type {
  StudentAttendanceInput,
  AttendanceListInput,
  AttendanceSaveInput,
} from '../../shared/schemas/attendance'
import { search } from './search'
export function attendanceScope(id: AnySQLiteColumn, employeeId?: string) {
  return employeeId
    ? sql`EXISTS (SELECT 1 FROM course ac JOIN classroom ar ON ar.id = ac.classroom_id WHERE ac.id = ${id} AND (ar.homeroom_teacher_id = ${employeeId} OR EXISTS (SELECT 1 FROM course_teacher atc WHERE atc.course_id = ac.id AND atc.teacher_id = ${employeeId})))`
    : undefined
}
export class AttendanceRepository {
  constructor(private readonly db: SchoolDatabase) {}
  list(schoolId: string, input: AttendanceListInput, employeeId?: string, id?: string) {
    const where = and(
      eq(course.schoolId, schoolId),
      attendanceScope(course.id, employeeId),
      id ? eq(attendanceSession.id, id) : undefined,
      input.date ? eq(attendanceSession.date, input.date) : undefined,
      input.status ? eq(attendanceSession.status, input.status) : undefined,
      search([attendanceSession.label], input.search),
    )
    return {
      items: this.db
        .select(getTableColumns(attendanceSession))
        .from(attendanceSession)
        .innerJoin(course, eq(course.id, attendanceSession.courseId))
        .where(where)
        .orderBy(
          sql`${attendanceSession.date} DESC`,
          attendanceSession.startTime,
          attendanceSession.id,
        )
        .limit(input.pageSize)
        .offset((input.page - 1) * input.pageSize)
        .all(),
      total: this.db
        .select({ n: count() })
        .from(attendanceSession)
        .innerJoin(course, eq(course.id, attendanceSession.courseId))
        .where(where)
        .get()!.n,
      page: input.page,
      pageSize: input.pageSize,
    }
  }
  history(schoolId: string, input: StudentAttendanceInput, employeeId?: string) {
    const where = and(
      eq(course.schoolId, schoolId),
      attendanceScope(course.id, employeeId),
      eq(attendanceRecord.studentId, input.studentId),
      input.date ? eq(attendanceSession.date, input.date) : undefined,
      input.status ? eq(attendanceSession.status, input.status) : undefined,
      search([attendanceSession.label, attendanceRecord.note], input.search),
    )
    const items = this.db
      .select({
        ...getTableColumns(attendanceSession),
        studentCode: attendanceRecord.studentCode,
        studentName: attendanceRecord.studentName,
        studentStatus: attendanceRecord.status,
        note: attendanceRecord.note,
      })
      .from(attendanceSession)
      .innerJoin(course, eq(course.id, attendanceSession.courseId))
      .innerJoin(attendanceRecord, eq(attendanceRecord.sessionId, attendanceSession.id))
      .where(where)
      .orderBy(
        sql`${attendanceSession.date} DESC`,
        attendanceSession.startTime,
        attendanceSession.id,
      )
      .limit(input.pageSize)
      .offset((input.page - 1) * input.pageSize)
      .all()
    const total = this.db
      .select({ n: count() })
      .from(attendanceSession)
      .innerJoin(course, eq(course.id, attendanceSession.courseId))
      .innerJoin(attendanceRecord, eq(attendanceRecord.sessionId, attendanceSession.id))
      .where(where)
      .get()!.n
    return { items, total }
  }
  slots(schoolId: string, input: AttendanceListInput, employeeId?: string) {
    const where = and(
      eq(course.schoolId, schoolId),
      attendanceScope(course.id, employeeId),
      eq(course.active, true),
      eq(timetable.active, true),
      input.date
        ? eq(timetable.weekday, new Date(`${input.date}T00:00:00Z`).getUTCDay() || 7)
        : undefined,
      input.date
        ? and(lte(semester.startDate, input.date), gte(semester.endDate, input.date))
        : undefined,
      or(isNull(timetableException.id), ne(timetableException.mode, 'cancel')),
      eq(semester.active, true),
      search([course.code, classroom.name], input.search),
    )
    const exceptionJoin = and(
        eq(timetableException.timetableId, timetable.id),
        eq(timetableException.date, input.date ?? ''),
      ),
      start = sql<string>`coalesce(${timetableException.startTime},${timetable.startTime})`,
      end = sql<string>`coalesce(${timetableException.endTime},${timetable.endTime})`
    const label = sql<string>`${course.code} || ' · ' || ${subject.nameTh} || ' · ' || ${classroom.name} || ' · ' || ${academicYear.name} || ' / ' || ${semester.name} || ' · ' || ${start} || '–' || ${end} || CASE WHEN ${timetableException.mode} = 'override' THEN ' · ปรับเวลาเฉพาะวัน' ELSE '' END`
    return {
      items: this.db
        .select({ id: timetable.id, label, weekday: timetable.weekday })
        .from(timetable)
        .leftJoin(timetableException, exceptionJoin)
        .innerJoin(course, eq(course.id, timetable.courseId))
        .innerJoin(classroom, eq(classroom.id, course.classroomId))
        .innerJoin(semester, eq(semester.id, course.semesterId))
        .innerJoin(academicYear, eq(academicYear.id, semester.academicYearId))
        .innerJoin(subject, eq(subject.id, course.subjectId))
        .where(where)
        .orderBy(course.code, timetable.weekday, timetable.startTime, timetable.id)
        .limit(input.pageSize)
        .offset((input.page - 1) * input.pageSize)
        .all()
        .map(({ id, label, weekday }) => ({ id, label: `${weekdays[weekday - 1]} · ${label}` })),
      total: this.db
        .select({ n: count() })
        .from(timetable)
        .leftJoin(timetableException, exceptionJoin)
        .innerJoin(course, eq(course.id, timetable.courseId))
        .innerJoin(classroom, eq(classroom.id, course.classroomId))
        .innerJoin(semester, eq(semester.id, course.semesterId))
        .where(where)
        .get()!.n,
      page: input.page,
      pageSize: input.pageSize,
    }
  }
  courses(schoolId: string, input: AttendanceListInput, employeeId?: string) {
    const where = and(
      eq(course.schoolId, schoolId),
      attendanceScope(course.id, employeeId),
      eq(course.active, true),
      eq(classroom.active, true),
      eq(semester.active, true),
      eq(academicYear.active, true),
      search([course.code, subject.nameTh, classroom.name], input.search),
    )
    const base = this.db
      .select({
        id: course.id,
        label: sql<string>`${course.code} || ' · ' || ${subject.nameTh} || ' · ' || ${classroom.name} || ' · ' || ${academicYear.name} || ' / ' || ${semester.name}`,
      })
      .from(course)
      .innerJoin(classroom, eq(classroom.id, course.classroomId))
      .innerJoin(semester, eq(semester.id, course.semesterId))
      .innerJoin(academicYear, eq(academicYear.id, semester.academicYearId))
      .innerJoin(subject, eq(subject.id, course.subjectId))
      .where(where)
    return {
      items: base
        .orderBy(course.code, course.id)
        .limit(input.pageSize)
        .offset((input.page - 1) * input.pageSize)
        .all(),
      total: this.db
        .select({ n: count() })
        .from(course)
        .innerJoin(classroom, eq(classroom.id, course.classroomId))
        .innerJoin(semester, eq(semester.id, course.semesterId))
        .innerJoin(academicYear, eq(academicYear.id, semester.academicYearId))
        .innerJoin(subject, eq(subject.id, course.subjectId))
        .where(where)
        .get()!.n,
    }
  }
  hasContextSessions(id: string, kind: 'course' | 'semester') {
    return !!this.db
      .select({ id: attendanceSession.id })
      .from(attendanceSession)
      .innerJoin(course, eq(course.id, attendanceSession.courseId))
      .where(eq(kind === 'course' ? course.id : course.semesterId, id))
      .limit(1)
      .get()
  }
  accessibleCourse(schoolId: string, id: string, employeeId?: string) {
    return this.db
      .select()
      .from(course)
      .where(
        and(
          eq(course.id, id),
          eq(course.schoolId, schoolId),
          attendanceScope(course.id, employeeId),
        ),
      )
      .get()
  }
  roster(schoolId: string, roomId: string, yearId: string, date: string) {
    return this.db
      .select({
        studentId: student.id,
        enrollmentId: enrollment.id,
        studentCode: student.studentCode,
        studentName: sql<string>`${student.firstName} || ' ' || ${student.lastName}`,
      })
      .from(classroomHistory)
      .innerJoin(enrollment, eq(enrollment.id, classroomHistory.enrollmentId))
      .innerJoin(student, eq(student.id, enrollment.studentId))
      .where(
        and(
          eq(student.schoolId, schoolId),
          eq(enrollment.academicYearId, yearId),
          eq(classroomHistory.classroomId, roomId),
          isNull(classroomHistory.cancelledAt),
          lte(classroomHistory.startDate, date),
          or(isNull(classroomHistory.endDate), gt(classroomHistory.endDate, date)),
        ),
      )
      .orderBy(student.studentCode)
      .all()
  }
  entries(id: string) {
    return this.db
      .select({
        studentId: attendanceRecord.studentId,
        studentCode: attendanceRecord.studentCode,
        studentName: attendanceRecord.studentName,
        status: attendanceRecord.status,
        note: attendanceRecord.note,
      })
      .from(attendanceRecord)
      .where(eq(attendanceRecord.sessionId, id))
      .orderBy(attendanceRecord.studentCode, attendanceRecord.studentId)
      .all()
  }
  create(
    record: typeof attendanceSession.$inferInsert,
    roster: ReturnType<AttendanceRepository['roster']>,
  ) {
    this.db.insert(attendanceSession).values(record).run()
    for (const row of roster)
      this.db
        .insert(attendanceRecord)
        .values({ ...row, sessionId: record.id })
        .run()
  }
  saveEntries(id: string, entries: AttendanceSaveInput['entries']) {
    for (const entry of entries)
      this.db
        .update(attendanceRecord)
        .set({ status: entry.status, note: entry.note })
        .where(
          and(eq(attendanceRecord.sessionId, id), eq(attendanceRecord.studentId, entry.studentId)),
        )
        .run()
  }
  update(id: string, status: 'draft' | 'saved' | 'cancelled', now: string, reason?: string) {
    this.db
      .update(attendanceSession)
      .set({ status, updatedAt: now, ...(reason === undefined ? {} : { reason }) })
      .where(eq(attendanceSession.id, id))
      .run()
  }
  hasRoomSessions(
    roomId: string,
    start: string,
    end?: string,
    startTime?: string,
    endTime?: string,
  ) {
    return !!this.db
      .select({ id: attendanceSession.id })
      .from(attendanceSession)
      .innerJoin(course, eq(course.id, attendanceSession.courseId))
      .where(
        and(
          eq(course.classroomId, roomId),
          ne(attendanceSession.status, 'cancelled'),
          gte(attendanceSession.date, start),
          end ? lte(attendanceSession.date, end) : undefined,
          startTime ? gt(attendanceSession.endTime, startTime) : undefined,
          endTime ? lt(attendanceSession.startTime, endTime) : undefined,
        ),
      )
      .limit(1)
      .get()
  }
  hasSlotSessions(id: string, date?: string, liveOnly = false) {
    return !!this.db
      .select({ id: attendanceSession.id })
      .from(attendanceSession)
      .where(
        and(
          eq(attendanceSession.timetableId, id),
          date ? eq(attendanceSession.date, date) : undefined,
          liveOnly ? ne(attendanceSession.status, 'cancelled') : undefined,
        ),
      )
      .limit(1)
      .get()
  }
}
