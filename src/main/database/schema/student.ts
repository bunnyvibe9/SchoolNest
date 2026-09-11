import { sql } from 'drizzle-orm'
import {
  sqliteTable,
  text,
  integer,
  uniqueIndex,
  index,
  check,
  primaryKey,
} from 'drizzle-orm/sqlite-core'
import { school, timestamps } from './school'
import { academicYear } from './academic'
import { classroom } from './teaching'
export const student = sqliteTable(
  'student',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => school.id, { onDelete: 'restrict' }),
    studentCode: text('student_code').notNull(),
    prefix: text('prefix').notNull().default(''),
    firstName: text('first_name').notNull(),
    lastName: text('last_name').notNull(),
    firstNameEn: text('first_name_en').notNull().default(''),
    lastNameEn: text('last_name_en').notNull().default(''),
    nickname: text('nickname').notNull().default(''),
    nationalId: text('national_id').notNull().default(''),
    birthDate: text('birth_date'),
    gender: text('gender', { enum: ['male', 'female', 'unspecified'] }).notNull(),
    phone: text('phone').notNull().default(''),
    email: text('email').notNull().default(''),
    address: text('address').notNull().default(''),
    admissionDate: text('admission_date'),
    status: text('status', {
      enum: ['studying', 'graduated', 'transferred', 'withdrawn', 'suspended'],
    }).notNull(),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('student_school_code').on(t.schoolId, t.studentCode),
    index('student_school_name').on(t.schoolId, t.firstName, t.lastName),
    check('student_active', sql`${t.active} IN (0,1)`),
    check('student_gender', sql`${t.gender} IN ('male','female','unspecified')`),
    check(
      'student_status',
      sql`${t.status} IN ('studying','graduated','transferred','withdrawn','suspended')`,
    ),
  ],
)
export const guardian = sqliteTable(
  'guardian',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => school.id, { onDelete: 'restrict' }),
    firstName: text('first_name').notNull(),
    lastName: text('last_name').notNull(),
    phone: text('phone').notNull().default(''),
    email: text('email').notNull().default(''),
    address: text('address').notNull().default(''),
    occupation: text('occupation').notNull().default(''),
    ...timestamps(),
  },
  (t) => [index('guardian_school_name').on(t.schoolId, t.firstName, t.lastName)],
)
export const studentGuardian = sqliteTable(
  'student_guardian',
  {
    studentId: text('student_id')
      .notNull()
      .references(() => student.id, { onDelete: 'restrict' }),
    guardianId: text('guardian_id')
      .notNull()
      .references(() => guardian.id, { onDelete: 'restrict' }),
    relationship: text('relationship').notNull(),
    isPrimary: integer('is_primary', { mode: 'boolean' }).notNull(),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    ...timestamps(),
  },
  (t) => [
    primaryKey({ columns: [t.studentId, t.guardianId] }),
    index('student_guardian_guardian').on(t.guardianId),
    uniqueIndex('student_primary_guardian')
      .on(t.studentId)
      .where(sql`${t.isPrimary} = 1 AND ${t.active} = 1`),
    check('student_guardian_flags', sql`${t.active} IN (0,1) AND ${t.isPrimary} IN (0,1)`),
  ],
)
export const enrollment = sqliteTable(
  'enrollment',
  {
    id: text('id').primaryKey(),
    studentId: text('student_id')
      .notNull()
      .references(() => student.id, { onDelete: 'restrict' }),
    academicYearId: text('academic_year_id')
      .notNull()
      .references(() => academicYear.id, { onDelete: 'restrict' }),
    status: text('status', { enum: ['active', 'completed', 'withdrawn'] })
      .notNull()
      .default('active'),
    endDate: text('end_date'),
    reason: text('reason').notNull().default(''),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('enrollment_student_year').on(t.studentId, t.academicYearId),
    index('enrollment_year').on(t.academicYearId),
    check('enrollment_status', sql`${t.status} IN ('active','completed','withdrawn')`),
    check(
      'enrollment_end_state',
      sql`(${t.status} = 'active' AND ${t.endDate} IS NULL) OR (${t.status} != 'active' AND ${t.endDate} IS NOT NULL)`,
    ),
  ],
)
export const classroomHistory = sqliteTable(
  'student_classroom_history',
  {
    id: text('id').primaryKey(),
    enrollmentId: text('enrollment_id')
      .notNull()
      .references(() => enrollment.id, { onDelete: 'restrict' }),
    classroomId: text('classroom_id')
      .notNull()
      .references(() => classroom.id, { onDelete: 'restrict' }),
    startDate: text('start_date').notNull(),
    endDate: text('end_date'),
    cancelledAt: text('cancelled_at'),
    cancellationReason: text('cancellation_reason').notNull().default(''),
    reason: text('reason').notNull().default(''),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('history_enrollment_start')
      .on(t.enrollmentId, t.startDate)
      .where(sql`${t.cancelledAt} IS NULL`),
    uniqueIndex('history_open_enrollment')
      .on(t.enrollmentId)
      .where(sql`${t.endDate} IS NULL AND ${t.cancelledAt} IS NULL`),
    index('history_classroom_dates').on(t.classroomId, t.startDate, t.endDate),
    check('history_dates', sql`${t.endDate} IS NULL OR ${t.endDate} > ${t.startDate}`),
  ],
)
