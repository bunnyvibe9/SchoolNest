import { and, eq, gte, lt, isNull, sql, count, desc } from 'drizzle-orm'
import type { SchoolDatabase } from '../database/database'
import { scoreSheet, studentScore, gradeRevision } from '../database/schema/scores'
import { assessment } from '../database/schema/assessment'
import { course } from '../database/schema/teaching'
import { gradingSchemeItem } from '../database/schema/grade'
import type { AttendanceRepository } from './attendance.repository'
import { assignedAcademicFilter } from './academic-scope'
import { search } from './search'
import type {
  StudentGradeHistoryInput,
  StudentGradeHistoryItem,
  ScoresSaveInput,
  GradeSnapshot,
} from '../../shared/schemas/scores'
export class ScoresRepository {
  constructor(private readonly db: SchoolDatabase) {}
  // ponytail: scans revision JSON; index per-student revision rows if history queries become slow.
  studentHistory(schoolId: string, input: StudentGradeHistoryInput, employeeId?: string) {
    const label = sql<string>`json_extract(${gradeRevision.payload}, '$.label')`,
      result = sql`json_each(${gradeRevision.payload}, '$.results') AS student_result`,
      match = sql`json_extract(student_result.value, '$.studentId') = ${input.studentId}`,
      where = and(
        eq(course.schoolId, schoolId),
        employeeId ? assignedAcademicFilter('course', course.id, employeeId) : undefined,
        input.currentOnly ? isNull(gradeRevision.reopenedAt) : undefined,
        search([label], input.search),
      )
    const items: StudentGradeHistoryItem[] = this.db
      .select({
        id: gradeRevision.id,
        courseId: gradeRevision.courseId,
        label,
        maxScore: sql<string>`json_extract(${gradeRevision.payload}, '$.maxScore')`,
        rosterDate: sql<string>`json_extract(${gradeRevision.payload}, '$.rosterDate')`,
        createdAt: gradeRevision.createdAt,
        reopenedAt: gradeRevision.reopenedAt,
        reason: gradeRevision.reason,
        studentId: sql<string>`json_extract(student_result.value, '$.studentId')`,
        studentCode: sql<string>`json_extract(student_result.value, '$.studentCode')`,
        studentName: sql<string>`json_extract(student_result.value, '$.studentName')`,
        percentage: sql<string>`json_extract(student_result.value, '$.percentage')`,
        coursePoints: sql<string>`json_extract(student_result.value, '$.coursePoints')`,
        grade: sql<string>`json_extract(student_result.value, '$.grade')`,
        gradePoint: sql<string>`json_extract(student_result.value, '$.gradePoint')`,
      })
      .from(gradeRevision)
      .innerJoin(course, eq(course.id, gradeRevision.courseId))
      .innerJoin(result, match)
      .where(where)
      .orderBy(desc(gradeRevision.createdAt), gradeRevision.id)
      .limit(input.pageSize)
      .offset((input.page - 1) * input.pageSize)
      .all()
    return {
      items,
      total: this.db
        .select({ n: count() })
        .from(gradeRevision)
        .innerJoin(course, eq(course.id, gradeRevision.courseId))
        .innerJoin(result, match)
        .where(where)
        .get()!.n,
    }
  }
  sheet(id: string) {
    return this.db.select().from(scoreSheet).where(eq(scoreSheet.id, id)).get()
  }
  sheets(courseId: string) {
    return this.db
      .select({
        id: scoreSheet.id,
        assessmentId: scoreSheet.assessmentId,
        rosterDate: scoreSheet.rosterDate,
        assessmentName: scoreSheet.assessmentName,
        maxScore: scoreSheet.maxScore,
        cancelled: scoreSheet.cancelled,
        reason: scoreSheet.reason,
        updatedAt: scoreSheet.updatedAt,
      })
      .from(scoreSheet)
      .innerJoin(assessment, eq(assessment.id, scoreSheet.assessmentId))
      .where(eq(assessment.courseId, courseId))
      .orderBy(scoreSheet.createdAt, scoreSheet.id)
      .all()
  }
  activeSheet(assessmentId: string) {
    return this.db
      .select()
      .from(scoreSheet)
      .where(and(eq(scoreSheet.assessmentId, assessmentId), eq(scoreSheet.cancelled, false)))
      .get()
  }
  entries(id: string) {
    return this.db
      .select({
        studentId: studentScore.studentId,
        studentCode: studentScore.studentCode,
        studentName: studentScore.studentName,
        score: studentScore.score,
      })
      .from(studentScore)
      .where(eq(studentScore.sheetId, id))
      .orderBy(studentScore.studentCode, studentScore.studentId)
      .all()
      .map((row) => ({ ...row, score: row.score === null ? null : row.score.toFixed(2) }))
  }
  create(data: typeof scoreSheet.$inferInsert, roster: ReturnType<AttendanceRepository['roster']>) {
    this.db.insert(scoreSheet).values(data).run()
    for (const row of roster)
      this.db
        .insert(studentScore)
        .values({ ...row, sheetId: data.id })
        .run()
  }
  save(id: string, entries: ScoresSaveInput['entries'], now: string) {
    for (const entry of entries)
      this.db
        .update(studentScore)
        .set({ score: entry.score === null ? null : Number(entry.score) })
        .where(and(eq(studentScore.sheetId, id), eq(studentScore.studentId, entry.studentId)))
        .run()
    this.db.update(scoreSheet).set({ updatedAt: now }).where(eq(scoreSheet.id, id)).run()
  }
  cancel(id: string, now: string, reason: string) {
    this.db
      .update(scoreSheet)
      .set({ cancelled: true, updatedAt: now, reason })
      .where(eq(scoreSheet.id, id))
      .run()
  }
  assessments(courseId: string) {
    return this.db
      .select()
      .from(assessment)
      .where(eq(assessment.courseId, courseId))
      .orderBy(assessment.sortOrder, assessment.id)
      .all()
  }
  ranges(schemeId: string) {
    return this.db
      .select({
        minScore: gradingSchemeItem.minScore,
        maxScore: gradingSchemeItem.maxScore,
        grade: gradingSchemeItem.grade,
        gradePoint: gradingSchemeItem.gradePoint,
      })
      .from(gradingSchemeItem)
      .where(eq(gradingSchemeItem.gradingSchemeId, schemeId))
      .orderBy(gradingSchemeItem.minScore)
      .all()
  }
  current(courseId: string) {
    return this.db
      .select({ id: gradeRevision.id })
      .from(gradeRevision)
      .where(and(eq(gradeRevision.courseId, courseId), isNull(gradeRevision.reopenedAt)))
      .get()
  }
  revisions(courseId: string) {
    return this.db
      .select({
        id: gradeRevision.id,
        createdAt: gradeRevision.createdAt,
        reopenedAt: gradeRevision.reopenedAt,
        reason: gradeRevision.reason,
      })
      .from(gradeRevision)
      .where(eq(gradeRevision.courseId, courseId))
      .orderBy(gradeRevision.createdAt, gradeRevision.id)
      .all()
  }
  revisionHeader(id: string) {
    return this.db
      .select({
        id: gradeRevision.id,
        courseId: gradeRevision.courseId,
        createdAt: gradeRevision.createdAt,
        reopenedAt: gradeRevision.reopenedAt,
      })
      .from(gradeRevision)
      .where(eq(gradeRevision.id, id))
      .get()
  }
  revision(id: string) {
    return this.db.select().from(gradeRevision).where(eq(gradeRevision.id, id)).get()
  }
  finalize(id: string, courseId: string, payload: GradeSnapshot, now: string) {
    this.db.insert(gradeRevision).values({ id, courseId, payload, createdAt: now }).run()
  }
  reopen(id: string, now: string, reason: string) {
    this.db
      .update(gradeRevision)
      .set({ reopenedAt: now, reason })
      .where(eq(gradeRevision.id, id))
      .run()
  }
  hasSemesterSheets(id: string) {
    return !!this.db
      .select({ id: scoreSheet.id })
      .from(scoreSheet)
      .innerJoin(assessment, eq(assessment.id, scoreSheet.assessmentId))
      .innerJoin(course, eq(course.id, assessment.courseId))
      .where(eq(course.semesterId, id))
      .limit(1)
      .get()
  }
  hasRoomSheets(roomId: string, startDate: string, endExclusive?: string) {
    return !!this.db
      .select({ id: scoreSheet.id })
      .from(scoreSheet)
      .innerJoin(assessment, eq(assessment.id, scoreSheet.assessmentId))
      .innerJoin(course, eq(course.id, assessment.courseId))
      .where(
        and(
          eq(course.classroomId, roomId),
          eq(scoreSheet.cancelled, false),
          gte(scoreSheet.rosterDate, startDate),
          endExclusive ? lt(scoreSheet.rosterDate, endExclusive) : undefined,
        ),
      )
      .limit(1)
      .get()
  }
}
