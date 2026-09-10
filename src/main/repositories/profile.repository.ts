import type { ProfileIds, ProfileReferenceInput } from '../../shared/schemas/user'
import { student, guardian } from '../database/schema/student'
import { search } from './search'
import { and, eq, count, sql } from 'drizzle-orm'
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
  set(userId: string, profile: ProfileIds) {
    this.db
      .insert(userProfile)
      .values({ userId, ...profile })
      .onConflictDoUpdate({ target: userProfile.userId, set: profile })
      .run()
  }
  references(schoolId: string, input: ProfileReferenceInput) {
    const table = input.kind === 'student' ? student : guardian
    const where = and(
      eq(table.schoolId, schoolId),
      input.id ? eq(table.id, input.id) : undefined,
      search(
        [
          table.firstName,
          table.lastName,
          ...(input.kind === 'student' ? [student.studentCode] : []),
        ],
        input.search,
      ),
    )
    return {
      items: this.db
        .select({
          id: table.id,
          label: sql<string>`${input.kind === 'student' ? sql`${student.studentCode} || ' · '` : sql`''`} || ${table.firstName} || ' ' || ${table.lastName}`,
        })
        .from(table)
        .where(where)
        .orderBy(table.firstName, table.id)
        .limit(input.pageSize)
        .offset((input.page - 1) * input.pageSize)
        .all(),
      total: this.db.select({ n: count() }).from(table).where(where).get()!.n,
      page: input.page,
      pageSize: input.pageSize,
    }
  }
  activeStudentAccounts(studentId: string) {
    return this.db
      .select({ id: appUser.id })
      .from(userProfile)
      .innerJoin(appUser, eq(appUser.id, userProfile.userId))
      .where(and(eq(userProfile.studentId, studentId), eq(appUser.active, true)))
      .all()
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
