import { and, eq, inArray } from 'drizzle-orm'
import type { SchoolDatabase } from '../database/database'
import { role, rolePermission, userRole } from '../database/schema/auth'
import type { RoleSaveInput } from '../../shared/schemas/user'
export class RoleRepository {
  constructor(private readonly db: SchoolDatabase) {}
  list(schoolId: string) {
    const rows = this.db
      .select()
      .from(role)
      .where(eq(role.schoolId, schoolId))
      .orderBy(role.code)
      .all()
    const ids = rows.map((row) => row.id)
    const grants = ids.length
      ? this.db.select().from(rolePermission).where(inArray(rolePermission.roleId, ids)).all()
      : []
    return rows.map((row) => ({
      ...row,
      grants: grants
        .filter((grant) => grant.roleId === row.id)
        .map((grant) => ({ code: grant.permissionCode, scope: grant.scope })),
    }))
  }
  find(schoolId: string, id: string) {
    return this.db
      .select()
      .from(role)
      .where(and(eq(role.schoolId, schoolId), eq(role.id, id)))
      .get()
  }
  users(roleId: string) {
    return this.db
      .select({ userId: userRole.userId })
      .from(userRole)
      .where(eq(userRole.roleId, roleId))
      .all()
  }
  save(id: string, schoolId: string, input: RoleSaveInput) {
    const now = new Date().toISOString()
    if (input.id)
      this.db.update(role).set({ name: input.name, updatedAt: now }).where(eq(role.id, id)).run()
    else
      this.db
        .insert(role)
        .values({
          id,
          schoolId,
          code: input.code,
          name: input.name,
          createdAt: now,
          updatedAt: now,
        })
        .run()
    this.db.delete(rolePermission).where(eq(rolePermission.roleId, id)).run()
    if (input.grants.length)
      this.db
        .insert(rolePermission)
        .values(
          input.grants.map((grant) => ({
            roleId: id,
            permissionCode: grant.code,
            scope: grant.scope,
          })),
        )
        .run()
  }
}
