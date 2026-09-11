import { and, eq, count, ne } from 'drizzle-orm'
import type { SchoolDatabase } from '../database/database'
import { assessment } from '../database/schema/assessment'
import { course } from '../database/schema/teaching'
import { assignedAcademicFilter } from './academic-scope'
import { search } from './search'
import type { AssessmentData, AssessmentListInput } from '../../shared/schemas/assessment'
export class AssessmentRepository {
  constructor(private readonly db: SchoolDatabase) {}
  course(schoolId: string, id: string, employeeId?: string) {
    return this.db
      .select()
      .from(course)
      .where(
        and(
          eq(course.id, id),
          eq(course.schoolId, schoolId),
          employeeId ? assignedAcademicFilter('course', course.id, employeeId) : undefined,
        ),
      )
      .get()
  }
  list(input: AssessmentListInput) {
    const where = and(
      eq(assessment.courseId, input.courseId),
      input.active === undefined ? undefined : eq(assessment.active, input.active),
      search([assessment.name, assessment.description], input.search),
    )
    return {
      items: this.db
        .select()
        .from(assessment)
        .where(where)
        .orderBy(assessment.sortOrder, assessment.name, assessment.id)
        .limit(input.pageSize)
        .offset((input.page - 1) * input.pageSize)
        .all(),
      total: this.db.select({ n: count() }).from(assessment).where(where).get()!.n,
      page: input.page,
      pageSize: input.pageSize,
    }
  }
  find(id: string) {
    return this.db.select().from(assessment).where(eq(assessment.id, id)).get()
  }
  activeWeights(courseId: string, excludeId?: string) {
    return this.db
      .select({ weight: assessment.weight })
      .from(assessment)
      .where(
        and(
          eq(assessment.courseId, courseId),
          eq(assessment.active, true),
          excludeId ? ne(assessment.id, excludeId) : undefined,
        ),
      )
      .all()
      .map((row) => row.weight)
  }
  hasCourse(id: string) {
    return !!this.db
      .select({ id: assessment.id })
      .from(assessment)
      .where(eq(assessment.courseId, id))
      .limit(1)
      .get()
  }
  save(id: string, data: AssessmentData, now: string, exists: boolean) {
    const values = { ...data, maxScore: Number(data.maxScore), weight: Number(data.weight) }
    if (exists)
      this.db
        .update(assessment)
        .set({ ...values, updatedAt: now })
        .where(eq(assessment.id, id))
        .run()
    else
      this.db
        .insert(assessment)
        .values({ id, ...values, createdAt: now, updatedAt: now })
        .run()
  }
}
