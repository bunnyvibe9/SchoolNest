import { sql } from 'drizzle-orm'
import { sqliteTable, text, index, uniqueIndex, primaryKey, check } from 'drizzle-orm/sqlite-core'
import { timetable } from './timetable'
import { course } from './teaching'
import { student, enrollment } from './student'
import { timestamps } from './school'
export const attendanceSession = sqliteTable(
  'attendance_session',
  {
    id: text('id').primaryKey(),
    creationNote: text('creation_note').notNull().default(''),
    timetableId: text('timetable_id').references(() => timetable.id, { onDelete: 'restrict' }),
    courseId: text('course_id')
      .notNull()
      .references(() => course.id, { onDelete: 'restrict' }),
    date: text('date').notNull(),
    startTime: text('start_time').notNull(),
    endTime: text('end_time').notNull(),
    label: text('label').notNull(),
    status: text('status', { enum: ['draft', 'saved', 'cancelled'] })
      .notNull()
      .default('draft'),
    reason: text('reason').notNull().default(''),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('attendance_live_slot_date')
      .on(t.timetableId, t.date)
      .where(sql`${t.status} != 'cancelled'`),
    index('attendance_course_date').on(t.courseId, t.date),
    check('attendance_session_status', sql`${t.status} IN ('draft','saved','cancelled')`),
    check('attendance_session_times', sql`${t.startTime} < ${t.endTime}`),
  ],
)
export const attendanceRecord = sqliteTable(
  'attendance_record',
  {
    sessionId: text('session_id')
      .notNull()
      .references(() => attendanceSession.id, { onDelete: 'restrict' }),
    studentId: text('student_id')
      .notNull()
      .references(() => student.id, { onDelete: 'restrict' }),
    enrollmentId: text('enrollment_id')
      .notNull()
      .references(() => enrollment.id, { onDelete: 'restrict' }),
    studentCode: text('student_code').notNull(),
    studentName: text('student_name').notNull(),
    status: text('status', { enum: ['present', 'absent', 'late', 'excused'] }),
    note: text('note').notNull().default(''),
  },
  (t) => [
    primaryKey({ columns: [t.sessionId, t.studentId] }),
    index('attendance_student').on(t.studentId),
    check(
      'attendance_record_status',
      sql`${t.status} IS NULL OR ${t.status} IN ('present','absent','late','excused')`,
    ),
  ],
)
