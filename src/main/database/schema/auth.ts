import { sql } from 'drizzle-orm'
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core'
import { school, timestamps } from './school'

export const appUser = sqliteTable(
  'app_user',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => school.id, { onDelete: 'restrict' }),
    username: text('username').notNull(),
    email: text('email'),
    passwordHash: text('password_hash').notNull(),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    lastLoginAt: text('last_login_at'),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('app_user_username').on(sql`lower(${t.username})`),
    check('app_user_active', sql`${t.active} IN (0,1)`),
  ],
)

export const role = sqliteTable(
  'role',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => school.id, { onDelete: 'restrict' }),
    code: text('code').notNull(),
    name: text('name').notNull(),
    ...timestamps(),
  },
  (t) => [uniqueIndex('role_school_code').on(t.schoolId, t.code)],
)

export const permission = sqliteTable('permission', {
  code: text('code').primaryKey(),
  name: text('name').notNull(),
})
export const rolePermission = sqliteTable(
  'role_permission',
  {
    roleId: text('role_id')
      .notNull()
      .references(() => role.id, { onDelete: 'cascade' }),
    permissionCode: text('permission_code')
      .notNull()
      .references(() => permission.code, { onDelete: 'restrict' }),
    scope: text('scope', { enum: ['school', 'assigned', 'own'] }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.roleId, t.permissionCode] }),
    check('permission_scope', sql`${t.scope} IN ('school','assigned','own')`),
  ],
)

export const userRole = sqliteTable(
  'user_role',
  {
    userId: text('user_id')
      .notNull()
      .references(() => appUser.id, { onDelete: 'restrict' }),
    roleId: text('role_id')
      .notNull()
      .references(() => role.id, { onDelete: 'restrict' }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.roleId] })],
)

export const auditLog = sqliteTable(
  'audit_log',
  {
    id: text('id').primaryKey(),
    // Nullable only for legacy events whose school cannot be established safely.
    schoolId: text('school_id').references(() => school.id, { onDelete: 'restrict' }),
    userId: text('user_id').references(() => appUser.id, { onDelete: 'restrict' }),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    oldData: text('old_data'),
    newData: text('new_data'),
    createdAt: text('created_at').notNull(),
  },
  (t) => [
    index('audit_log_created_at').on(t.createdAt),
    index('audit_log_school_created').on(t.schoolId, t.createdAt, t.id),
  ],
)
