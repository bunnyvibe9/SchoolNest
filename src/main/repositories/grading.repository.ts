import { and, count, eq, isNull } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import type { SchoolDatabase } from '../database/database'
import { gradingScheme, gradingSchemeItem } from '../database/schema/grade'
import { course } from '../database/schema/teaching'
import { gradeRevision } from '../database/schema/scores'
import { search } from './search'
import type { GradingListInput, GradingSaveInput } from '../../shared/schemas/grading'
export class GradingRepository {
  constructor(private readonly db: SchoolDatabase) {}
  list(schoolId: string, input: GradingListInput) {
    const where = and(
      eq(gradingScheme.schoolId, schoolId),
      input.active === undefined ? undefined : eq(gradingScheme.active, input.active),
      search([gradingScheme.name, gradingScheme.description], input.search),
    )
    return {
      items: this.db
        .select({
          id: gradingScheme.id,
          name: gradingScheme.name,
          description: gradingScheme.description,
          active: gradingScheme.active,
          updatedAt: gradingScheme.updatedAt,
        })
        .from(gradingScheme)
        .where(where)
        .orderBy(gradingScheme.name, gradingScheme.id)
        .limit(input.pageSize)
        .offset((input.page - 1) * input.pageSize)
        .all(),
      total: this.db.select({ n: count() }).from(gradingScheme).where(where).get()!.n,
    }
  }
  find(schoolId: string, id: string) {
    return this.db
      .select()
      .from(gradingScheme)
      .where(and(eq(gradingScheme.id, id), eq(gradingScheme.schoolId, schoolId)))
      .get()
  }
  ranges(id: string) {
    return this.db
      .select({
        minScore: gradingSchemeItem.minScore,
        maxScore: gradingSchemeItem.maxScore,
        grade: gradingSchemeItem.grade,
        gradePoint: gradingSchemeItem.gradePoint,
      })
      .from(gradingSchemeItem)
      .where(eq(gradingSchemeItem.gradingSchemeId, id))
      .orderBy(gradingSchemeItem.minScore)
      .all()
      .map((r) => ({
        ...r,
        minScore: r.minScore.toFixed(2),
        maxScore: r.maxScore.toFixed(2),
        gradePoint: r.gradePoint.toFixed(2),
      }))
  }
  locked(id: string) {
    return !!this.db
      .select({ id: course.id })
      .from(course)
      .innerJoin(gradeRevision, eq(gradeRevision.courseId, course.id))
      .where(and(eq(course.gradingSchemeId, id), isNull(gradeRevision.reopenedAt)))
      .limit(1)
      .get()
  }
  activeCourses(id: string) {
    return !!this.db
      .select({ id: course.id })
      .from(course)
      .where(and(eq(course.gradingSchemeId, id), eq(course.active, true)))
      .limit(1)
      .get()
  }
  save(schoolId: string, id: string, input: GradingSaveInput, now: string) {
    const values = {
      name: input.name,
      description: input.description,
      active: input.active,
      updatedAt: now,
    }
    if (input.id) this.db.update(gradingScheme).set(values).where(eq(gradingScheme.id, id)).run()
    else
      this.db
        .insert(gradingScheme)
        .values({ ...values, id, schoolId, createdAt: now })
        .run()
    this.db.delete(gradingSchemeItem).where(eq(gradingSchemeItem.gradingSchemeId, id)).run()
    for (const [sortOrder, row] of [...input.ranges]
      .sort((a, b) => Number(a.minScore) - Number(b.minScore))
      .entries())
      this.db
        .insert(gradingSchemeItem)
        .values({
          id: randomUUID(),
          gradingSchemeId: id,
          sortOrder,
          grade: row.grade,
          minScore: Number(row.minScore),
          maxScore: Number(row.maxScore),
          gradePoint: Number(row.gradePoint),
        })
        .run()
  }
}
