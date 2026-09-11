import { sql } from 'drizzle-orm'
import {
  sqliteTable,
  text,
  real,
  integer,
  check,
  index,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core'
import { course } from './teaching'
import { timestamps } from './school'
export const assessment = sqliteTable(
  'assessment',
  {
    id: text('id').primaryKey(),
    courseId: text('course_id')
      .notNull()
      .references(() => course.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    maxScore: real('max_score').notNull(),
    weight: real('weight').notNull(),
    sortOrder: integer('sort_order').notNull(),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('assessment_course_name').on(t.courseId, t.name),
    index('assessment_course_order').on(t.courseId, t.sortOrder),
    check('assessment_max_score', sql`${t.maxScore} > 0 AND ${t.maxScore} <= 10000`),
    check('assessment_weight', sql`${t.weight} > 0 AND ${t.weight} <= 100`),
    check('assessment_sort_order', sql`${t.sortOrder} >= 0 AND ${t.sortOrder} <= 10000`),
    check('assessment_active', sql`${t.active} IN (0,1)`),
  ],
)
