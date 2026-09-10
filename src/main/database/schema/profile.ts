import { sqliteTable, text, index, check } from 'drizzle-orm/sqlite-core'
import { sql } from 'drizzle-orm'
import { student, guardian } from './student'
import { appUser } from './auth'
import { employee } from './employee'
export const userProfile = sqliteTable(
  'user_profile',
  {
    userId: text('user_id')
      .primaryKey()
      .references(() => appUser.id, { onDelete: 'restrict' }),
    employeeId: text('employee_id').references(() => employee.id, { onDelete: 'restrict' }),
    studentId: text('student_id').references(() => student.id, { onDelete: 'restrict' }),
    guardianId: text('guardian_id').references(() => guardian.id, { onDelete: 'restrict' }),
  },
  (t) => [
    index('user_profile_employee').on(t.employeeId),
    index('user_profile_student').on(t.studentId),
    index('user_profile_guardian').on(t.guardianId),
    check(
      'user_profile_one_identity',
      sql`(${t.employeeId} IS NOT NULL) + (${t.studentId} IS NOT NULL) + (${t.guardianId} IS NOT NULL) <= 1`,
    ),
  ],
)
