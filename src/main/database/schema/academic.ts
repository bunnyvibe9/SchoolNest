import { sql } from 'drizzle-orm'
import { check, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { school, timestamps } from './school'

export const academicYear = sqliteTable(
  'academic_year',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => school.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    startDate: text('start_date').notNull(),
    endDate: text('end_date').notNull(),
    isCurrent: integer('is_current', { mode: 'boolean' }).notNull().default(false),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('academic_year_school_name').on(t.schoolId, t.name),
    uniqueIndex('academic_year_current')
      .on(t.schoolId)
      .where(sql`${t.isCurrent} = 1`),
    check('academic_year_dates', sql`${t.startDate} <= ${t.endDate}`),
    check('academic_year_booleans', sql`${t.active} IN (0,1) AND ${t.isCurrent} IN (0,1)`),
  ],
)

export const semester = sqliteTable(
  'semester',
  {
    id: text('id').primaryKey(),
    academicYearId: text('academic_year_id')
      .notNull()
      .references(() => academicYear.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    termNo: integer('term_no').notNull(),
    startDate: text('start_date').notNull(),
    endDate: text('end_date').notNull(),
    isCurrent: integer('is_current', { mode: 'boolean' }).notNull().default(false),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('semester_year_term').on(t.academicYearId, t.termNo),
    uniqueIndex('semester_current')
      .on(t.academicYearId)
      .where(sql`${t.isCurrent} = 1`),
    check('semester_dates', sql`${t.startDate} <= ${t.endDate}`),
    check('semester_term_positive', sql`${t.termNo} > 0`),
    check('semester_booleans', sql`${t.active} IN (0,1) AND ${t.isCurrent} IN (0,1)`),
  ],
)
