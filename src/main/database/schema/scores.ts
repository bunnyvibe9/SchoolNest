import { sql } from 'drizzle-orm'
import {
  sqliteTable,
  text,
  real,
  integer,
  uniqueIndex,
  index,
  primaryKey,
  check,
} from 'drizzle-orm/sqlite-core'
import { assessment } from './assessment'
import { course } from './teaching'
import { student, enrollment } from './student'
import { timestamps } from './school'
import type { GradeSnapshot } from '../../../shared/schemas/scores'
export const scoreSheet = sqliteTable(
  'score_sheet',
  {
    id: text('id').primaryKey(),
    assessmentId: text('assessment_id')
      .notNull()
      .references(() => assessment.id, { onDelete: 'restrict' }),
    rosterDate: text('roster_date').notNull(),
    assessmentName: text('assessment_name').notNull(),
    maxScore: real('max_score').notNull(),
    cancelled: integer('cancelled', { mode: 'boolean' }).notNull().default(false),
    reason: text('reason').notNull().default(''),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('score_sheet_current')
      .on(t.assessmentId)
      .where(sql`${t.cancelled} = 0`),
    index('score_sheet_assessment').on(t.assessmentId),
    check('score_sheet_cancelled', sql`${t.cancelled} IN (0,1)`),
    check('score_sheet_max', sql`${t.maxScore} > 0 AND ${t.maxScore} <= 10000`),
  ],
)
export const studentScore = sqliteTable(
  'student_score',
  {
    sheetId: text('sheet_id')
      .notNull()
      .references(() => scoreSheet.id, { onDelete: 'restrict' }),
    studentId: text('student_id')
      .notNull()
      .references(() => student.id, { onDelete: 'restrict' }),
    enrollmentId: text('enrollment_id')
      .notNull()
      .references(() => enrollment.id, { onDelete: 'restrict' }),
    studentCode: text('student_code').notNull(),
    studentName: text('student_name').notNull(),
    score: real('score'),
  },
  (t) => [
    primaryKey({ columns: [t.sheetId, t.studentId] }),
    index('student_score_student').on(t.studentId),
    check(
      'student_score_range',
      sql`${t.score} IS NULL OR (${t.score} >= 0 AND ${t.score} <= 10000)`,
    ),
  ],
)
export const gradeRevision = sqliteTable(
  'grade_revision',
  {
    id: text('id').primaryKey(),
    courseId: text('course_id')
      .notNull()
      .references(() => course.id, { onDelete: 'restrict' }),
    payload: text('payload', { mode: 'json' }).$type<GradeSnapshot>().notNull(),
    createdAt: text('created_at').notNull(),
    reopenedAt: text('reopened_at'),
    reason: text('reason').notNull().default(''),
  },
  (t) => [
    uniqueIndex('grade_revision_current')
      .on(t.courseId)
      .where(sql`${t.reopenedAt} IS NULL`),
    index('grade_revision_course').on(t.courseId),
  ],
)
