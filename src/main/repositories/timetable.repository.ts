import {
  and,
  eq,
  ne,
  lte,
  gte,
  lt,
  gt,
  count,
  getTableColumns,
  inArray,
  or,
  exists,
  isNull,
} from 'drizzle-orm'
import type { SchoolDatabase } from '../database/database'
import { attendanceSession } from '../database/schema/attendance'
import { timetable, timetableException } from '../database/schema/timetable'
import { course, courseTeacher, classroom, subject } from '../database/schema/teaching'
import { semester, academicYear } from '../database/schema/academic'
import { assignedAcademicFilter } from './academic-scope'
import { search } from './search'
import type {
  TimetableExceptionListInput,
  TimetableData,
  TimetableListInput,
} from '../../shared/schemas/timetable'
export class TimetableRepository {
  constructor(private readonly db: SchoolDatabase) {}
  exception(timetableId: string, date: string) {
    return this.db
      .select()
      .from(timetableException)
      .where(
        and(eq(timetableException.timetableId, timetableId), eq(timetableException.date, date)),
      )
      .get()
  }
  exceptions(input: TimetableExceptionListInput) {
    const where = and(
      eq(timetableException.timetableId, input.timetableId),
      input.date ? eq(timetableException.date, input.date) : undefined,
      search([timetableException.reason], input.search),
    )
    return {
      items: this.db
        .select()
        .from(timetableException)
        .where(where)
        .orderBy(timetableException.date, timetableException.id)
        .limit(input.pageSize)
        .offset((input.page - 1) * input.pageSize)
        .all(),
      total: this.db.select({ n: count() }).from(timetableException).where(where).get()!.n,
    }
  }
  forSlot(id: string) {
    return this.db
      .select()
      .from(timetableException)
      .where(eq(timetableException.timetableId, id))
      .all()
  }
  saveException(data: typeof timetableException.$inferInsert, exists: boolean) {
    if (exists)
      this.db.update(timetableException).set(data).where(eq(timetableException.id, data.id)).run()
    else this.db.insert(timetableException).values(data).run()
  }
  private resources(roomId: string, teacherIds: string[]) {
    return or(
      eq(course.classroomId, roomId),
      teacherIds.length
        ? exists(
            this.db
              .select({ id: courseTeacher.teacherId })
              .from(courseTeacher)
              .where(
                and(
                  eq(courseTeacher.courseId, course.id),
                  inArray(courseTeacher.teacherId, teacherIds),
                ),
              ),
          )
        : undefined,
    )
  }
  exceptionConflicts(
    input: TimetableData,
    schoolId: string,
    roomId: string,
    teacherIds: string[],
    startDate: string,
    endDate: string,
    excludeId?: string,
  ) {
    return this.db
      .select({ date: timetableException.date })
      .from(timetableException)
      .innerJoin(timetable, eq(timetable.id, timetableException.timetableId))
      .innerJoin(course, eq(course.id, timetable.courseId))
      .where(
        and(
          eq(course.schoolId, schoolId),
          eq(timetable.active, true),
          eq(timetableException.mode, 'override'),
          gte(timetableException.date, startDate),
          lte(timetableException.date, endDate),
          lt(timetableException.startTime, input.endTime),
          gt(timetableException.endTime, input.startTime),
          excludeId ? ne(timetable.id, excludeId) : undefined,
          this.resources(roomId, teacherIds),
        ),
      )
      .all()
  }
  hasAttendanceConflict(
    input: TimetableData,
    schoolId: string,
    roomId: string,
    teacherIds: string[],
    date: string,
    excludeId: string,
  ) {
    return !!this.db
      .select({ date: attendanceSession.date })
      .from(attendanceSession)
      .innerJoin(course, eq(course.id, attendanceSession.courseId))
      .where(
        and(
          eq(course.schoolId, schoolId),
          ne(attendanceSession.status, 'cancelled'),
          eq(attendanceSession.date, date),
          lt(attendanceSession.startTime, input.endTime),
          gt(attendanceSession.endTime, input.startTime),
          or(isNull(attendanceSession.timetableId), ne(attendanceSession.timetableId, excludeId)),
          this.resources(roomId, teacherIds),
        ),
      )
      .limit(1)
      .get()
  }
  list(schoolId: string, input: TimetableListInput, employeeId?: string, id?: string) {
    const where = and(
      eq(course.schoolId, schoolId),
      id ? eq(timetable.id, id) : undefined,
      input.courseId ? eq(timetable.courseId, input.courseId) : undefined,
      input.semesterId ? eq(course.semesterId, input.semesterId) : undefined,
      input.weekday ? eq(timetable.weekday, input.weekday) : undefined,
      input.active === undefined ? undefined : eq(timetable.active, input.active),
      employeeId ? assignedAcademicFilter('course', course.id, employeeId) : undefined,
      search([course.code, subject.nameTh, classroom.name], input.search),
    )
    const from = this.db
      .select({
        ...getTableColumns(timetable),
        courseCode: course.code,
        subjectName: subject.nameTh,
        classroomName: classroom.name,
        semesterName: semester.name,
        yearName: academicYear.name,
      })
      .from(timetable)
      .innerJoin(course, eq(course.id, timetable.courseId))
      .innerJoin(subject, eq(subject.id, course.subjectId))
      .innerJoin(classroom, eq(classroom.id, course.classroomId))
      .innerJoin(semester, eq(semester.id, course.semesterId))
      .innerJoin(academicYear, eq(academicYear.id, semester.academicYearId))
    const total = this.db
      .select({ n: count() })
      .from(timetable)
      .innerJoin(course, eq(course.id, timetable.courseId))
      .innerJoin(subject, eq(subject.id, course.subjectId))
      .innerJoin(classroom, eq(classroom.id, course.classroomId))
      .where(where)
      .get()!.n
    return {
      items: from
        .where(where)
        .orderBy(timetable.weekday, timetable.startTime, course.code, timetable.id)
        .limit(input.pageSize)
        .offset((input.page - 1) * input.pageSize)
        .all(),
      total,
      page: input.page,
      pageSize: input.pageSize,
    }
  }
  forCourse(id: string) {
    return this.db.select().from(timetable).where(eq(timetable.courseId, id)).all()
  }
  forSemester(id: string) {
    return this.db
      .select({ id: timetable.id })
      .from(timetable)
      .innerJoin(course, eq(course.id, timetable.courseId))
      .where(eq(course.semesterId, id))
      .limit(1)
      .all()
  }
  conflicts(
    input: TimetableData,
    schoolId: string,
    roomId: string,
    teacherIds: string[],
    startDate: string,
    endDate: string,
    excludeId?: string,
  ) {
    return this.db
      .select({ id: timetable.id, startDate: semester.startDate, endDate: semester.endDate })
      .from(timetable)
      .innerJoin(course, eq(course.id, timetable.courseId))
      .innerJoin(semester, eq(semester.id, course.semesterId))
      .where(
        and(
          eq(course.schoolId, schoolId),
          eq(timetable.active, true),
          eq(timetable.weekday, input.weekday),
          lt(timetable.startTime, input.endTime),
          gt(timetable.endTime, input.startTime),
          lte(semester.startDate, endDate),
          gte(semester.endDate, startDate),
          excludeId ? ne(timetable.id, excludeId) : undefined,
          this.resources(roomId, teacherIds),
        ),
      )
      .all()
  }
  save(id: string, data: TimetableData, now: string, exists: boolean) {
    if (exists)
      this.db
        .update(timetable)
        .set({ ...data, updatedAt: now })
        .where(eq(timetable.id, id))
        .run()
    else
      this.db
        .insert(timetable)
        .values({ id, ...data, createdAt: now, updatedAt: now })
        .run()
  }
}
