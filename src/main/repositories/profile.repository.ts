import { and, eq } from 'drizzle-orm'
import type { SchoolDatabase } from '../database/database'
import { userProfile } from '../database/schema/profile'
import { appUser, userRole, role } from '../database/schema/auth'
export class ProfileRepository {
  constructor(private readonly db: SchoolDatabase) {}
  employeeId(userId: string) {
    return (
      this.db.select().from(userProfile).where(eq(userProfile.userId, userId)).get()?.employeeId ??
      null
    )
  }
  setEmployee(userId: string, employeeId: string | null) {
    this.db
      .insert(userProfile)
      .values({ userId, employeeId })
      .onConflictDoUpdate({ target: userProfile.userId, set: { employeeId } })
      .run()
  }
  activeAccounts(employeeId: string) {
    return this.db
      .select({ id: appUser.id })
      .from(userProfile)
      .innerJoin(appUser, eq(appUser.id, userProfile.userId))
      .where(and(eq(userProfile.employeeId, employeeId), eq(appUser.active, true)))
      .all()
  }
  activeAccountRoles(employeeId: string) {
    return this.db
      .select({ code: role.code })
      .from(userProfile)
      .innerJoin(appUser, eq(appUser.id, userProfile.userId))
      .innerJoin(userRole, eq(userRole.userId, appUser.id))
      .innerJoin(role, eq(role.id, userRole.roleId))
      .where(and(eq(userProfile.employeeId, employeeId), eq(appUser.active, true)))
      .all()
      .map((row) => row.code)
  }
}
