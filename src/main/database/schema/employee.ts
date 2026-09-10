import { sql } from 'drizzle-orm'
import { check, integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { school, timestamps } from './school'
import { role } from './auth'
export const employee = sqliteTable(
  'employee',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => school.id, { onDelete: 'restrict' }),
    employeeCode: text('employee_code').notNull(),
    prefix: text('prefix').notNull().default(''),
    firstName: text('first_name').notNull(),
    lastName: text('last_name').notNull(),
    firstNameEn: text('first_name_en').notNull().default(''),
    lastNameEn: text('last_name_en').notNull().default(''),
    phone: text('phone').notNull().default(''),
    email: text('email').notNull().default(''),
    imageUrl: text('image_url'),
    position: text('position').notNull().default(''),
    department: text('department').notNull().default(''),
    hireDate: text('hire_date'),
    status: text('status', { enum: ['active', 'resigned', 'retired', 'suspended'] }).notNull(),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('employee_school_code').on(t.schoolId, t.employeeCode),
    check('employee_status', sql`${t.status} IN ('active','resigned','retired','suspended')`),
    check('employee_active', sql`${t.active} IN (0,1)`),
  ],
)
export const employeeRole = sqliteTable(
  'employee_role',
  {
    employeeId: text('employee_id')
      .notNull()
      .references(() => employee.id, { onDelete: 'restrict' }),
    roleId: text('role_id')
      .notNull()
      .references(() => role.id, { onDelete: 'restrict' }),
  },
  (t) => [primaryKey({ columns: [t.employeeId, t.roleId] })],
)
