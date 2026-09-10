import { z } from 'zod'
import { passwordSchema, usernameSchema } from './setup'
import { permissionCatalog, type PermissionCode, type Scope } from '../permissions'
export const listSchema = z.strictObject({
  page: z.number().int().min(1).max(100000).default(1),
  pageSize: z.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(100).default(''),
})
export type ListInput = z.infer<typeof listSchema>
export interface Page<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
}
export const userCreateSchema = z.strictObject({
  username: usernameSchema,
  employeeId: z.uuid().nullable().optional(),
  studentId: z.uuid().nullable().optional(),
  guardianId: z.uuid().nullable().optional(),
  email: z.union([z.email(), z.literal('')]),
  password: passwordSchema,
  roleIds: z
    .array(z.uuid())
    .max(20)
    .refine((values) => new Set(values).size === values.length),
})
export const userUpdateSchema = z.strictObject({
  id: z.uuid(),
  employeeId: z.uuid().nullable().optional(),
  studentId: z.uuid().nullable().optional(),
  guardianId: z.uuid().nullable().optional(),
  email: z.union([z.email(), z.literal('')]),
  active: z.boolean(),
  roleIds: z
    .array(z.uuid())
    .max(20)
    .refine((values) => new Set(values).size === values.length),
  expectedUpdatedAt: z.iso.datetime(),
})
export const resetPasswordSchema = z.strictObject({ id: z.uuid(), password: passwordSchema })
export const roleSaveSchema = z.strictObject({
  id: z.uuid().optional(),
  code: z.string().regex(/^[a-z][a-z0-9_]{2,39}$/),
  name: z.string().trim().min(1).max(100),
  grants: z
    .array(
      z.strictObject({
        code: z.custom<PermissionCode>(
          (value) => typeof value === 'string' && Object.hasOwn(permissionCatalog, value),
        ),
        scope: z.enum(['school', 'assigned', 'own']),
      }),
    )
    .max(100)
    .refine((values) => new Set(values.map((value) => value.code)).size === values.length),
  expectedUpdatedAt: z.iso.datetime().optional(),
})
export type UserCreateInput = z.infer<typeof userCreateSchema>
export type UserUpdateInput = z.infer<typeof userUpdateSchema>
export type RoleSaveInput = z.infer<typeof roleSaveSchema>
export interface UserSummary {
  id: string
  employeeId: string | null
  studentId: string | null
  guardianId: string | null
  username: string
  email: string | null
  active: boolean
  lastLoginAt: string | null
  updatedAt: string
  roleIds: string[]
}
export interface RoleDetails {
  id: string
  code: string
  name: string
  updatedAt: string
  grants: { code: PermissionCode; scope: Scope }[]
}

export const profileIdsSchema = z
  .strictObject({
    employeeId: z.uuid().nullable(),
    studentId: z.uuid().nullable(),
    guardianId: z.uuid().nullable(),
  })
  .refine(
    (value) => [value.employeeId, value.studentId, value.guardianId].filter(Boolean).length <= 1,
    'บัญชีหนึ่งผูกประวัติได้ไม่เกินหนึ่งประเภท',
  )
export type ProfileIds = z.infer<typeof profileIdsSchema>
export const profileReferenceSchema = listSchema.extend({
  kind: z.enum(['student', 'guardian']),
  id: z.uuid().optional(),
})
export type ProfileReferenceInput = z.infer<typeof profileReferenceSchema>
