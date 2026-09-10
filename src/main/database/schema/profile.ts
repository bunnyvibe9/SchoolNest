import { sqliteTable, text, index } from 'drizzle-orm/sqlite-core'
import { appUser } from './auth'
import { employee } from './employee'
// Student and guardian foreign keys are added with their domain migrations.
export const userProfile = sqliteTable(
  'user_profile',
  {
    userId: text('user_id')
      .primaryKey()
      .references(() => appUser.id, { onDelete: 'restrict' }),
    employeeId: text('employee_id').references(() => employee.id, { onDelete: 'restrict' }),
  },
  (t) => [index('user_profile_employee').on(t.employeeId)],
)
