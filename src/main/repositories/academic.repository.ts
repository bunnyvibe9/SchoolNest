import { and, count, eq, getTableColumns, inArray, or, sql, type SQL } from 'drizzle-orm'
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core'
import type { SchoolDatabase } from '../database/database'
import { academicYear, semester } from '../database/schema/academic'
import { gradeLevel, classroom, subject, course, courseTeacher } from '../database/schema/teaching'
import { employee, employeeRole } from '../database/schema/employee'
import { gradingScheme } from '../database/schema/grade'
import { appSetting } from '../database/schema/school'
import { role } from '../database/schema/auth'
import type { AcademicKind, AcademicListInput, AcademicData } from '../../shared/schemas/academic'
import { assignedAcademicFilter } from './academic-scope'

function search(columns: AnySQLiteColumn[], input: string): SQL | undefined {
  if (!input) return undefined
  const pattern = `%${input.replace(/[\\%_]/g, '\\$&')}%`
  return or(...columns.map((column) => sql`${column} LIKE ${pattern} ESCAPE '\\'`))
}
export class AcademicRepository {
  constructor(private readonly db: SchoolDatabase) {}
  list(
    kind: AcademicKind,
    schoolId: string,
    query: AcademicListInput,
    assignedEmployeeId?: string,
    recordId?: string,
  ) {
    const ids = {
      year: academicYear.id,
      semester: semester.id,
      level: gradeLevel.id,
      classroom: classroom.id,
      subject: subject.id,
      employee: employee.id,
      course: course.id,
    }
    const restriction = and(
      assignedEmployeeId ? assignedAcademicFilter(kind, ids[kind], assignedEmployeeId) : undefined,
      recordId ? eq(ids[kind], recordId) : undefined,
    )
    const offset = (query.page - 1) * query.pageSize
    const base = (school: AnySQLiteColumn, active: AnySQLiteColumn, columns: AnySQLiteColumn[]) =>
      and(
        eq(school, schoolId),
        restriction,
        query.active === undefined ? undefined : eq(active, query.active),
        search(columns, query.search),
      )
    switch (kind) {
      case 'year': {
        const filter = base(academicYear.schoolId, academicYear.active, [academicYear.name])
        return {
          rows: this.db
            .select()
            .from(academicYear)
            .where(filter)
            .orderBy(academicYear.startDate, academicYear.id)
            .limit(query.pageSize)
            .offset(offset)
            .all(),
          total: this.db.select({ n: count() }).from(academicYear).where(filter).get()!.n,
        }
      }
      case 'semester': {
        const filter = and(
          base(academicYear.schoolId, semester.active, [semester.name]),
          query.parentId ? eq(semester.academicYearId, query.parentId) : undefined,
        )
        return {
          rows: this.db
            .select({ ...getTableColumns(semester), yearName: academicYear.name })
            .from(semester)
            .innerJoin(academicYear, eq(academicYear.id, semester.academicYearId))
            .where(filter)
            .orderBy(academicYear.startDate, semester.termNo, semester.id)
            .limit(query.pageSize)
            .offset(offset)
            .all(),
          total: this.db
            .select({ n: count() })
            .from(semester)
            .innerJoin(academicYear, eq(academicYear.id, semester.academicYearId))
            .where(filter)
            .get()!.n,
        }
      }
      case 'level': {
        const filter = base(gradeLevel.schoolId, gradeLevel.active, [
          gradeLevel.code,
          gradeLevel.nameTh,
          gradeLevel.nameEn,
        ])
        return {
          rows: this.db
            .select()
            .from(gradeLevel)
            .where(filter)
            .orderBy(gradeLevel.sortOrder, gradeLevel.id)
            .limit(query.pageSize)
            .offset(offset)
            .all(),
          total: this.db.select({ n: count() }).from(gradeLevel).where(filter).get()!.n,
        }
      }
      case 'classroom': {
        const filter = and(
          base(classroom.schoolId, classroom.active, [classroom.code, classroom.name]),
          query.parentId ? eq(classroom.academicYearId, query.parentId) : undefined,
        )
        return {
          rows: this.db
            .select({ ...getTableColumns(classroom), yearName: academicYear.name })
            .from(classroom)
            .innerJoin(academicYear, eq(academicYear.id, classroom.academicYearId))
            .where(filter)
            .orderBy(classroom.name, classroom.id)
            .limit(query.pageSize)
            .offset(offset)
            .all(),
          total: this.db.select({ n: count() }).from(classroom).where(filter).get()!.n,
        }
      }
      case 'subject': {
        const filter = base(subject.schoolId, subject.active, [
          subject.code,
          subject.nameTh,
          subject.nameEn,
        ])
        return {
          rows: this.db
            .select()
            .from(subject)
            .where(filter)
            .orderBy(subject.code, subject.id)
            .limit(query.pageSize)
            .offset(offset)
            .all(),
          total: this.db.select({ n: count() }).from(subject).where(filter).get()!.n,
        }
      }
      case 'employee': {
        const filter = and(
          base(employee.schoolId, employee.active, [
            employee.employeeCode,
            employee.firstName,
            employee.lastName,
          ]),
          query.teachersOnly
            ? sql`EXISTS (SELECT 1 FROM employee_role er JOIN role r ON r.id = er.role_id WHERE er.employee_id = ${employee.id} AND r.code = 'teacher')`
            : undefined,
        )
        const rows = this.db
          .select()
          .from(employee)
          .where(filter)
          .orderBy(employee.employeeCode, employee.id)
          .limit(query.pageSize)
          .offset(offset)
          .all()
        const links = rows.length
          ? this.db
              .select({ employeeId: employeeRole.employeeId, code: role.code })
              .from(employeeRole)
              .innerJoin(role, eq(role.id, employeeRole.roleId))
              .where(
                inArray(
                  employeeRole.employeeId,
                  rows.map((row) => row.id),
                ),
              )
              .all()
          : []
        return {
          rows: rows.map((row) => ({
            ...row,
            teachingRoles: links
              .filter((link) => link.employeeId === row.id)
              .map((link) => link.code),
          })),
          total: this.db.select({ n: count() }).from(employee).where(filter).get()!.n,
        }
      }
      case 'course': {
        const filter = and(
          base(course.schoolId, course.active, [course.code, subject.nameTh, classroom.name]),
          query.parentId ? eq(course.semesterId, query.parentId) : undefined,
        )
        const rows = this.db
          .select({
            ...getTableColumns(course),
            subjectName: subject.nameTh,
            classroomName: classroom.name,
            semesterName: semester.name,
            yearName: academicYear.name,
          })
          .from(course)
          .innerJoin(subject, eq(subject.id, course.subjectId))
          .innerJoin(classroom, eq(classroom.id, course.classroomId))
          .innerJoin(semester, eq(semester.id, course.semesterId))
          .innerJoin(academicYear, eq(academicYear.id, semester.academicYearId))
          .where(filter)
          .orderBy(course.code, course.id)
          .limit(query.pageSize)
          .offset(offset)
          .all()
        const links = rows.length
          ? this.db
              .select()
              .from(courseTeacher)
              .where(
                inArray(
                  courseTeacher.courseId,
                  rows.map((row) => row.id),
                ),
              )
              .all()
          : []
        return {
          rows: rows.map((row) => ({
            ...row,
            teachers: links
              .filter((link) => link.courseId === row.id)
              .map(({ teacherId, role }) => ({ teacherId, role })),
          })),
          total: this.db
            .select({ n: count() })
            .from(course)
            .innerJoin(subject, eq(subject.id, course.subjectId))
            .innerJoin(classroom, eq(classroom.id, course.classroomId))
            .where(filter)
            .get()!.n,
        }
      }
    }
  }
  year(id: string) {
    return this.db.select().from(academicYear).where(eq(academicYear.id, id)).get()
  }
  term(id: string) {
    return this.db.select().from(semester).where(eq(semester.id, id)).get()
  }
  level(id: string) {
    return this.db.select().from(gradeLevel).where(eq(gradeLevel.id, id)).get()
  }
  room(id: string) {
    return this.db.select().from(classroom).where(eq(classroom.id, id)).get()
  }
  subject(id: string) {
    return this.db.select().from(subject).where(eq(subject.id, id)).get()
  }
  teachers(id: string) {
    return this.db
      .select({ teacherId: courseTeacher.teacherId, role: courseTeacher.role })
      .from(courseTeacher)
      .where(eq(courseTeacher.courseId, id))
      .all()
  }
  course(id: string) {
    return this.db.select().from(course).where(eq(course.id, id)).get()
  }
  employee(id: string) {
    return this.db.select().from(employee).where(eq(employee.id, id)).get()
  }
  scheme(id: string) {
    return this.db.select().from(gradingScheme).where(eq(gradingScheme.id, id)).get()
  }
  schemes(schoolId: string) {
    return this.db
      .select({ id: gradingScheme.id, name: gradingScheme.name })
      .from(gradingScheme)
      .where(and(eq(gradingScheme.schoolId, schoolId), eq(gradingScheme.active, true)))
      .orderBy(gradingScheme.name)
      .limit(100)
      .all()
  }
  terms(yearId: string) {
    return this.db.select().from(semester).where(eq(semester.academicYearId, yearId)).all()
  }
  roomsForYear(yearId: string) {
    return this.db
      .select({ id: classroom.id, active: classroom.active })
      .from(classroom)
      .where(eq(classroom.academicYearId, yearId))
      .all()
  }
  activeCoursesFor(field: 'semester' | 'classroom' | 'subject', id: string) {
    const column =
      field === 'semester'
        ? course.semesterId
        : field === 'classroom'
          ? course.classroomId
          : course.subjectId
    return !!this.db
      .select({ id: course.id })
      .from(course)
      .where(and(eq(column, id), eq(course.active, true)))
      .limit(1)
      .get()
  }
  levelUsed(id: string) {
    return !!this.db
      .select({ id: classroom.id })
      .from(classroom)
      .where(and(eq(classroom.gradeLevelId, id), eq(classroom.active, true)))
      .limit(1)
      .get()
  }
  employeeRoles(id: string) {
    return this.db
      .select({ code: role.code })
      .from(employeeRole)
      .innerJoin(role, eq(role.id, employeeRole.roleId))
      .where(eq(employeeRole.employeeId, id))
      .all()
      .map((row) => row.code)
  }
  activeTeacherUse(id: string) {
    return (
      !!this.db
        .select({ id: classroom.id })
        .from(classroom)
        .where(and(eq(classroom.homeroomTeacherId, id), eq(classroom.active, true)))
        .limit(1)
        .get() ||
      !!this.db
        .select({ id: course.id })
        .from(course)
        .innerJoin(courseTeacher, eq(courseTeacher.courseId, course.id))
        .where(and(eq(courseTeacher.teacherId, id), eq(course.active, true)))
        .limit(1)
        .get()
    )
  }
  saveYear(id: string, schoolId: string, data: AcademicData<'year'>, now: string, exists: boolean) {
    if (data.isCurrent)
      this.db
        .update(academicYear)
        .set({
          isCurrent: false,
          updatedAt: sql`strftime('%Y-%m-%dT%H:%M:%fZ', max(${academicYear.updatedAt}, ${now}), '+0.001 seconds')`,
        })
        .where(and(eq(academicYear.schoolId, schoolId), eq(academicYear.isCurrent, true)))
        .run()
    if (exists)
      this.db
        .update(academicYear)
        .set({ ...data, updatedAt: now })
        .where(eq(academicYear.id, id))
        .run()
    else
      this.db
        .insert(academicYear)
        .values({ id, schoolId, ...data, createdAt: now, updatedAt: now })
        .run()
  }
  saveTerm(id: string, data: AcademicData<'semester'>, now: string, exists: boolean) {
    if (data.isCurrent)
      this.db
        .update(semester)
        .set({
          isCurrent: false,
          updatedAt: sql`strftime('%Y-%m-%dT%H:%M:%fZ', max(${semester.updatedAt}, ${now}), '+0.001 seconds')`,
        })
        .where(and(eq(semester.academicYearId, data.academicYearId), eq(semester.isCurrent, true)))
        .run()
    if (exists)
      this.db
        .update(semester)
        .set({ ...data, updatedAt: now })
        .where(eq(semester.id, id))
        .run()
    else
      this.db
        .insert(semester)
        .values({ id, ...data, createdAt: now, updatedAt: now })
        .run()
  }
  syncCurrentSettings(schoolId: string, now: string) {
    const year = this.db
      .select()
      .from(academicYear)
      .where(and(eq(academicYear.schoolId, schoolId), eq(academicYear.isCurrent, true)))
      .get()
    const term = year ? this.terms(year.id).find((row) => row.isCurrent) : undefined
    for (const [key, value] of [
      ['school.default_academic_year', year?.id ?? ''],
      ['school.default_semester', term?.id ?? ''],
    ])
      this.db
        .insert(appSetting)
        .values({ key: key!, value: value!, updatedAt: now })
        .onConflictDoUpdate({ target: appSetting.key, set: { value: value!, updatedAt: now } })
        .run()
  }
  saveLevel(
    id: string,
    schoolId: string,
    data: AcademicData<'level'>,
    now: string,
    exists: boolean,
  ) {
    if (exists)
      this.db
        .update(gradeLevel)
        .set({ ...data, updatedAt: now })
        .where(eq(gradeLevel.id, id))
        .run()
    else
      this.db
        .insert(gradeLevel)
        .values({ id, schoolId, ...data, createdAt: now, updatedAt: now })
        .run()
  }
  saveRoom(
    id: string,
    schoolId: string,
    data: AcademicData<'classroom'>,
    now: string,
    exists: boolean,
  ) {
    if (exists)
      this.db
        .update(classroom)
        .set({ ...data, updatedAt: now })
        .where(eq(classroom.id, id))
        .run()
    else
      this.db
        .insert(classroom)
        .values({ id, schoolId, ...data, createdAt: now, updatedAt: now })
        .run()
  }
  saveSubject(
    id: string,
    schoolId: string,
    data: AcademicData<'subject'>,
    now: string,
    exists: boolean,
  ) {
    if (exists)
      this.db
        .update(subject)
        .set({ ...data, updatedAt: now })
        .where(eq(subject.id, id))
        .run()
    else
      this.db
        .insert(subject)
        .values({ id, schoolId, ...data, createdAt: now, updatedAt: now })
        .run()
  }
}
