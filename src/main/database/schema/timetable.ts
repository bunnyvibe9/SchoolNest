import { sql } from 'drizzle-orm'
import { sqliteTable, text, integer, index, check } from 'drizzle-orm/sqlite-core'
import { course } from './teaching'
import { timestamps } from './school'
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
