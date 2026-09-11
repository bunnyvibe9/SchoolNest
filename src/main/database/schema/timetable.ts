import { sql } from 'drizzle-orm'
import { sqliteTable, text, integer, index, check, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { course } from './teaching'
import { timestamps } from './school'
export const timetableException = sqliteTable(
  'timetable_exception',
  {
    id: text('id').primaryKey(),
    timetableId: text('timetable_id')
      .notNull()
      .references(() => timetable.id, { onDelete: 'restrict' }),
    date: text('date').notNull(),
    mode: text('mode', { enum: ['cancel', 'override', 'restore'] }).notNull(),
    startTime: text('start_time'),
    endTime: text('end_time'),
    reason: text('reason').notNull(),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('timetable_exception_slot_date').on(t.timetableId, t.date),
    index('timetable_exception_date').on(t.date),
    check('timetable_exception_mode', sql`${t.mode} IN ('cancel','override','restore')`),
    check('timetable_exception_reason', sql`length(trim(${t.reason})) BETWEEN 1 AND 1000`),
    check(
      'timetable_exception_times',
      sql`(${t.mode} != 'override' AND ${t.startTime} IS NULL AND ${t.endTime} IS NULL) OR (${t.mode} = 'override' AND ${t.startTime} IS NOT NULL AND ${t.endTime} IS NOT NULL AND length(${t.startTime}) = 5 AND length(${t.endTime}) = 5 AND ${t.startTime} GLOB '[0-2][0-9]:[0-5][0-9]' AND ${t.endTime} GLOB '[0-2][0-9]:[0-5][0-9]' AND ${t.startTime} < ${t.endTime} AND ${t.endTime} < '24:00')`,
    ),
  ],
)
export const timetable = sqliteTable(
  'timetable',
  {
    id: text('id').primaryKey(),
    courseId: text('course_id')
      .notNull()
      .references(() => course.id, { onDelete: 'restrict' }),
    weekday: integer('weekday').notNull(),
    startTime: text('start_time').notNull(),
    endTime: text('end_time').notNull(),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    ...timestamps(),
  },
  (t) => [
    index('timetable_course').on(t.courseId),
    index('timetable_day_time').on(t.weekday, t.startTime, t.endTime),
    check('timetable_weekday', sql`${t.weekday} IN (1,2,3,4,5,6,7)`),
    check('timetable_active', sql`${t.active} IN (0,1)`),
    check(
      'timetable_times',
      sql`length(${t.startTime}) = 5 AND length(${t.endTime}) = 5 AND ${t.startTime} GLOB '[0-2][0-9]:[0-5][0-9]' AND ${t.endTime} GLOB '[0-2][0-9]:[0-5][0-9]' AND ${t.startTime} < ${t.endTime} AND ${t.endTime} < '24:00'`,
    ),
  ],
)
