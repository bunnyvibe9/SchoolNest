import { sql } from 'drizzle-orm'
import {
  check,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core'
import { school, timestamps } from './school'
import { academicYear, semester } from './academic'
import { employee } from './employee'
import { gradingScheme } from './grade'
export const gradeLevel = sqliteTable(
  'grade_level',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => school.id, { onDelete: 'restrict' }),
    code: text('code').notNull(),
    nameTh: text('name_th').notNull(),
    nameEn: text('name_en').notNull().default(''),
    levelNo: integer('level_no').notNull(),
    sortOrder: integer('sort_order').notNull(),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('grade_level_school_code').on(t.schoolId, t.code),
    check('grade_level_numbers', sql`${t.levelNo} >= 0 AND ${t.sortOrder} >= 0`),
    check('grade_level_active', sql`${t.active} IN (0,1)`),
  ],
)
export const classroom = sqliteTable(
  'classroom',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => school.id, { onDelete: 'restrict' }),
    academicYearId: text('academic_year_id')
      .notNull()
      .references(() => academicYear.id, { onDelete: 'restrict' }),
    gradeLevelId: text('grade_level_id')
      .notNull()
      .references(() => gradeLevel.id, { onDelete: 'restrict' }),
    code: text('code').notNull(),
    name: text('name').notNull(),
    homeroomTeacherId: text('homeroom_teacher_id').references(() => employee.id, {
      onDelete: 'restrict',
    }),
    capacity: integer('capacity').notNull(),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('classroom_year_code').on(t.schoolId, t.academicYearId, t.code),
    index('classroom_homeroom_teacher').on(t.homeroomTeacherId),
    check('classroom_capacity', sql`${t.capacity} > 0`),
    check('classroom_active', sql`${t.active} IN (0,1)`),
  ],
)
export const subject = sqliteTable(
  'subject',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => school.id, { onDelete: 'restrict' }),
    code: text('code').notNull(),
    nameTh: text('name_th').notNull(),
    nameEn: text('name_en').notNull().default(''),
    description: text('description').notNull().default(''),
    credit: real('credit').notNull(),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('subject_school_code').on(t.schoolId, t.code),
    check('subject_credit', sql`${t.credit} >= 0`),
    check('subject_active', sql`${t.active} IN (0,1)`),
  ],
)
export const course = sqliteTable(
  'course',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => school.id, { onDelete: 'restrict' }),
    semesterId: text('semester_id')
      .notNull()
      .references(() => semester.id, { onDelete: 'restrict' }),
    subjectId: text('subject_id')
      .notNull()
      .references(() => subject.id, { onDelete: 'restrict' }),
    classroomId: text('classroom_id')
      .notNull()
      .references(() => classroom.id, { onDelete: 'restrict' }),
    gradingSchemeId: text('grading_scheme_id')
      .notNull()
      .references(() => gradingScheme.id, { onDelete: 'restrict' }),
    code: text('code').notNull(),
    maxScore: real('max_score').notNull(),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('course_school_code').on(t.schoolId, t.code),
    uniqueIndex('course_offering').on(t.semesterId, t.subjectId, t.classroomId),
    index('course_semester').on(t.semesterId),
    index('course_classroom').on(t.classroomId),
    check('course_max_score', sql`${t.maxScore} > 0`),
    check('course_active', sql`${t.active} IN (0,1)`),
  ],
)
export const courseTeacher = sqliteTable(
  'course_teacher',
  {
    courseId: text('course_id')
      .notNull()
      .references(() => course.id, { onDelete: 'restrict' }),
    teacherId: text('teacher_id')
      .notNull()
      .references(() => employee.id, { onDelete: 'restrict' }),
    role: text('role', { enum: ['main', 'assistant'] }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.courseId, t.teacherId] }),
    index('course_teacher_employee').on(t.teacherId),
    uniqueIndex('course_main_teacher')
      .on(t.courseId)
      .where(sql`${t.role} = 'main'`),
    check('course_teacher_role', sql`${t.role} IN ('main','assistant')`),
  ],
)
