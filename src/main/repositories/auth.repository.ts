import { nextVersion } from './version'
import { eq, sql } from 'drizzle-orm'
import type { SchoolDatabase } from '../database/database'
import { appUser, rolePermission, userRole } from '../database/schema/auth'

export class AuthRepository {
  constructor(private readonly db: SchoolDatabase) {}
  findByUsername(username: string) {
    return this.db
      .select()
      .from(appUser)
      .where(sql`lower(${appUser.username}) = ${username.toLowerCase()}`)
      .get()
  }
  findById(id: string) {
    return this.db.select().from(appUser).where(eq(appUser.id, id)).get()
  }
  grants(id: string) {
    return this.db
      .select({ code: rolePermission.permissionCode, scope: rolePermission.scope })
      .from(userRole)
      .innerJoin(rolePermission, eq(userRole.roleId, rolePermission.roleId))
      .where(eq(userRole.userId, id))
      .all()
  }
  recordLogin(id: string) {
    const now = new Date().toISOString()
    this.db
      .update(appUser)
      .set({ lastLoginAt: now, updatedAt: nextVersion(appUser.updatedAt) })
      .where(eq(appUser.id, id))
      .run()
  }
}
