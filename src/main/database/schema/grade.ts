import { sql } from 'drizzle-orm'
import { check, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { school, timestamps } from './school'
export const gradingScheme = sqliteTable(
  'grading_scheme',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => school.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('grading_scheme_school_name').on(t.schoolId, t.name),
    check('grading_scheme_active', sql`${t.active} IN (0,1)`),
  ],
)
export const gradingSchemeItem = sqliteTable(
  'grading_scheme_item',
  {
    id: text('id').primaryKey(),
    gradingSchemeId: text('grading_scheme_id')
      .notNull()
      .references(() => gradingScheme.id, { onDelete: 'restrict' }),
    minScore: real('min_score').notNull(),
    maxScore: real('max_score').notNull(),
    grade: text('grade').notNull(),
    gradePoint: real('grade_point').notNull(),
    sortOrder: integer('sort_order').notNull(),
  },
  (t) => [
    uniqueIndex('grading_scheme_item_order').on(t.gradingSchemeId, t.sortOrder),
    check(
      'grading_scheme_item_range',
      sql`${t.minScore} >= 0 AND ${t.maxScore} <= 100 AND ${t.minScore} < ${t.maxScore} AND ${t.gradePoint} >= 0`,
    ),
  ],
)
