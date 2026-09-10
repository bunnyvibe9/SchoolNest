import { nextVersion } from './version'
import { and, count, eq, inArray, like, sql } from 'drizzle-orm'
import type { SchoolDatabase } from '../database/database'
import { appUser, role, rolePermission, userRole } from '../database/schema/auth'
import { userProfile } from '../database/schema/profile'
import type {
  ListInput,
  UserCreateInput,
  UserSummary,
  UserUpdateInput,
} from '../../shared/schemas/user'

export class UserRepository {
  constructor(private readonly db: SchoolDatabase) {}
  private fields = {
    id: appUser.id,
    employeeId: userProfile.employeeId,
    studentId: userProfile.studentId,
    guardianId: userProfile.guardianId,
    username: appUser.username,
    email: appUser.email,
    active: appUser.active,
    lastLoginAt: appUser.lastLoginAt,
    updatedAt: appUser.updatedAt,
  }
  list(schoolId: string, input: ListInput) {
    const filter = and(
      eq(appUser.schoolId, schoolId),
      like(appUser.username, `%${input.search.replace(/[%_]/g, '')}%`),
    )
    const items = this.db
      .select(this.fields)
      .from(appUser)
      .leftJoin(userProfile, eq(userProfile.userId, appUser.id))
      .where(filter)
      .orderBy(appUser.username)
      .limit(input.pageSize)
      .offset((input.page - 1) * input.pageSize)
      .all()
    const ids = items.map((item) => item.id)
    const roles = ids.length
      ? this.db.select().from(userRole).where(inArray(userRole.userId, ids)).all()
      : []
    return {
      items: items.map((item) => ({
        ...item,
        roleIds: roles.filter((link) => link.userId === item.id).map((link) => link.roleId),
      })),
      total: this.db.select({ total: count() }).from(appUser).where(filter).get()!.total,
      page: input.page,
      pageSize: input.pageSize,
    }
  }
  find(schoolId: string, id: string): UserSummary | undefined {
    const user = this.db
      .select(this.fields)
      .from(appUser)
      .leftJoin(userProfile, eq(userProfile.userId, appUser.id))
      .where(and(eq(appUser.schoolId, schoolId), eq(appUser.id, id)))
      .get()
    return user
      ? {
          ...user,
          roleIds: this.db
            .select()
            .from(userRole)
            .where(eq(userRole.userId, id))
            .all()
            .map((link) => link.roleId),
        }
      : undefined
  }
  roles(schoolId: string) {
    return this.db.select().from(role).where(eq(role.schoolId, schoolId)).orderBy(role.code).all()
  }
  grants(roleId: string) {
    return this.db
      .select({ code: rolePermission.permissionCode, scope: rolePermission.scope })
      .from(rolePermission)
      .where(eq(rolePermission.roleId, roleId))
      .all()
  }
  activeSuperAdmins(schoolId: string) {
    return this.db
      .select({ total: count() })
      .from(appUser)
      .innerJoin(userRole, eq(userRole.userId, appUser.id))
      .innerJoin(role, eq(role.id, userRole.roleId))
      .where(
        and(eq(appUser.schoolId, schoolId), eq(appUser.active, true), eq(role.code, 'super_admin')),
      )
      .get()!.total
  }
  create(
    id: string,
    schoolId: string,
    input: Omit<UserCreateInput, 'password'>,
    passwordHash: string,
  ) {
    const now = new Date().toISOString()
    this.db
      .insert(appUser)
      .values({
        id,
        schoolId,
        username: input.username,
        email: input.email || null,
        passwordHash,
        createdAt: now,
        updatedAt: now,
      })
      .run()
    this.setRoles(id, input.roleIds)
  }
  update(input: UserUpdateInput) {
    this.db
      .update(appUser)
      .set({
        email: input.email || null,
        active: input.active,
        updatedAt: nextVersion(appUser.updatedAt),
      })
      .where(eq(appUser.id, input.id))
      .run()
    this.setRoles(input.id, input.roleIds)
  }
  private setRoles(userId: string, roleIds: string[]) {
    this.db.delete(userRole).where(eq(userRole.userId, userId)).run()
    if (roleIds.length)
      this.db
        .insert(userRole)
        .values(roleIds.map((roleId) => ({ userId, roleId })))
        .run()
  }
  resetPassword(id: string, passwordHash: string) {
    this.db
      .update(appUser)
      .set({ passwordHash, updatedAt: nextVersion(appUser.updatedAt) })
      .where(eq(appUser.id, id))
      .run()
  }
  usernameExists(username: string) {
    return !!this.db
      .select({ id: appUser.id })
      .from(appUser)
      .where(sql`lower(${appUser.username}) = ${username.toLowerCase()}`)
      .get()
  }
}
