import { search } from './search'
import { and, eq, isNull, sql, count, getTableColumns, inArray } from 'drizzle-orm'
import type { SchoolDatabase } from '../database/database'
import {
  student,
  guardian,
  studentGuardian,
  enrollment,
  classroomHistory,
} from '../database/schema/student'
import { classroom } from '../database/schema/teaching'
import { academicYear } from '../database/schema/academic'
import type { StudentData, StudentListInput, GuardianData } from '../../shared/schemas/student'

export class StudentRepository {
  constructor(private readonly db: SchoolDatabase) {}
  existingCodes(schoolId: string, codes: string[]) {
    const found = new Set<string>()
    for (let i = 0; i < codes.length; i += 500) {
      for (const row of this.db
        .select({ code: student.studentCode })
        .from(student)
        .where(
          and(
            eq(student.schoolId, schoolId),
            inArray(student.studentCode, codes.slice(i, i + 500)),
          ),
        )
        .all())
        found.add(row.code)
    }
    return found
  }
  private classroomName(date: string) {
    // Keep the correlated outer ID qualified in single-table projections.
    return sql<
      string | null
    >`(SELECT cr.name FROM enrollment en JOIN student_classroom_history h ON h.enrollment_id = en.id JOIN classroom cr ON cr.id = h.classroom_id JOIN academic_year yr ON yr.id = en.academic_year_id WHERE en.student_id = student.id AND h.cancelled_at IS NULL AND yr.is_current = 1 AND h.start_date <= ${date} AND (h.end_date IS NULL OR h.end_date > ${date}) AND yr.start_date <= ${date} AND yr.end_date >= ${date} LIMIT 1)`
  }
  currentClassroom(id: string, date: string) {
    return (
      this.db
        .select({ name: this.classroomName(date) })
        .from(student)
        .where(eq(student.id, id))
        .get()?.name ?? null
    )
  }
  private roster(date: string, employeeId?: string, classroomId?: string) {
    return sql`EXISTS (SELECT 1 FROM enrollment se JOIN student_classroom_history sh ON sh.enrollment_id = se.id JOIN classroom sr ON sr.id = sh.classroom_id JOIN academic_year sy ON sy.id = se.academic_year_id WHERE se.student_id = ${student.id} AND sh.cancelled_at IS NULL AND sh.start_date <= ${date} AND (sh.end_date IS NULL OR sh.end_date > ${date}) AND sy.start_date <= ${date} AND sy.end_date >= ${date} ${classroomId ? sql`AND sr.id = ${classroomId}` : sql``} ${employeeId ? sql`AND (sr.homeroom_teacher_id = ${employeeId} OR EXISTS (SELECT 1 FROM course sc JOIN course_teacher st ON st.course_id = sc.id JOIN semester sm ON sm.id = sc.semester_id WHERE sc.classroom_id = sr.id AND st.teacher_id = ${employeeId} AND sm.start_date <= ${date} AND sm.end_date >= ${date}))` : sql``})`
  }
  private filter(schoolId: string, query: StudentListInput, date: string, employeeId?: string) {
    return and(
      eq(student.schoolId, schoolId),
      query.active === undefined ? undefined : eq(student.active, query.active),
      search(
        [student.studentCode, student.firstName, student.lastName, student.nickname],
        query.search,
      ),
      employeeId || query.classroomId
        ? this.roster(date, employeeId, query.classroomId)
        : undefined,
    )
  }
  exportRows(schoolId: string, query: StudentListInput, date: string, employeeId?: string) {
    return this.db
      .select(getTableColumns(student))
      .from(student)
      .where(this.filter(schoolId, query, date, employeeId))
      .orderBy(student.studentCode, student.id)
      .limit(10001)
      .all()
  }
  list(schoolId: string, query: StudentListInput, date: string, employeeId?: string) {
    const where = this.filter(schoolId, query, date, employeeId)
    const items = this.db
      .select({
        id: student.id,
        studentCode: student.studentCode,
        firstName: student.firstName,
        lastName: student.lastName,
        active: student.active,
        status: student.status,
        updatedAt: student.updatedAt,
        classroomName: this.classroomName(date),
      })
      .from(student)
      .where(where)
      .orderBy(student.studentCode, student.id)
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize)
      .all()
    return {
      items,
      total: this.db.select({ n: count() }).from(student).where(where).get()!.n,
      page: query.page,
      pageSize: query.pageSize,
    }
  }
  find(id: string, schoolId: string, date: string, employeeId?: string) {
    return this.db
      .select()
      .from(student)
      .where(
        and(
          eq(student.id, id),
          eq(student.schoolId, schoolId),
          employeeId ? this.roster(date, employeeId) : undefined,
        ),
      )
      .get()
  }
  save(id: string, schoolId: string, data: StudentData, now: string, exists: boolean) {
    if (exists)
      this.db
        .update(student)
        .set({ ...data, updatedAt: now })
        .where(eq(student.id, id))
        .run()
    else
      this.db
        .insert(student)
        .values({ id, schoolId, ...data, createdAt: now, updatedAt: now })
        .run()
  }
  guardians(id: string) {
    return this.db
      .select({
        id: guardian.id,
        updatedAt: guardian.updatedAt,
        firstName: guardian.firstName,
        lastName: guardian.lastName,
        phone: guardian.phone,
        email: guardian.email,
        address: guardian.address,
        occupation: guardian.occupation,
        relationship: studentGuardian.relationship,
        isPrimary: studentGuardian.isPrimary,
      })
      .from(studentGuardian)
      .innerJoin(guardian, eq(guardian.id, studentGuardian.guardianId))
      .where(and(eq(studentGuardian.studentId, id), eq(studentGuardian.active, true)))
      .orderBy(guardian.firstName, guardian.id)
      .all()
  }
  guardian(id: string, schoolId: string) {
    return this.db
      .select()
      .from(guardian)
      .where(and(eq(guardian.id, id), eq(guardian.schoolId, schoolId)))
      .get()
  }
  guardianReferences(schoolId: string, query: StudentListInput) {
    const where = and(
      eq(guardian.schoolId, schoolId),
      search([guardian.firstName, guardian.lastName, guardian.phone], query.search),
    )
    return {
      items: this.db
        .select({
          id: guardian.id,
          label: sql<string>`${guardian.firstName} || ' ' || ${guardian.lastName} || ' · ' || ${guardian.phone}`,
        })
        .from(guardian)
        .where(where)
        .orderBy(guardian.firstName, guardian.id)
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize)
        .all(),
      total: this.db.select({ n: count() }).from(guardian).where(where).get()!.n,
      page: query.page,
      pageSize: query.pageSize,
    }
  }
  updateGuardian(id: string, data: GuardianData, now: string) {
    this.db
      .update(guardian)
      .set({ ...data, updatedAt: now })
      .where(eq(guardian.id, id))
      .run()
  }
  addGuardian(id: string, schoolId: string, data: GuardianData, now: string) {
    this.db
      .insert(guardian)
      .values({ id, schoolId, ...data, createdAt: now, updatedAt: now })
      .run()
  }
  deactivateLinks(studentId: string, now: string) {
    this.db
      .update(studentGuardian)
      .set({ active: false, updatedAt: now })
      .where(eq(studentGuardian.studentId, studentId))
      .run()
  }
  link(
    studentId: string,
    guardianId: string,
    relationship: string,
    isPrimary: boolean,
    now: string,
  ) {
    this.db
      .insert(studentGuardian)
      .values({
        studentId,
        guardianId,
        relationship,
        isPrimary,
        active: true,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [studentGuardian.studentId, studentGuardian.guardianId],
        set: { relationship, isPrimary, active: true, updatedAt: now },
      })
      .run()
  }
  enrollments(id: string) {
    return this.db
      .select({ ...getTableColumns(enrollment), yearName: academicYear.name })
      .from(enrollment)
      .innerJoin(academicYear, eq(academicYear.id, enrollment.academicYearId))
      .where(eq(enrollment.studentId, id))
      .orderBy(academicYear.startDate, enrollment.id)
      .all()
      .map((row) => {
        const history = this.history(row.id, true)
        return {
          ...row,
          history: history.filter((h) => h.cancelledAt === null),
          cancelledHistory: history.filter((h) => h.cancelledAt !== null),
        }
      })
  }
  history(id: string, includeCancelled = false) {
    return this.db
      .select({ ...getTableColumns(classroomHistory), classroomName: classroom.name })
      .from(classroomHistory)
      .innerJoin(classroom, eq(classroom.id, classroomHistory.classroomId))
      .where(
        and(
          eq(classroomHistory.enrollmentId, id),
          includeCancelled ? undefined : isNull(classroomHistory.cancelledAt),
        ),
      )
      .orderBy(classroomHistory.startDate, classroomHistory.id)
      .all()
  }
}
