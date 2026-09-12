import { randomUUID } from 'node:crypto'
import type { SchoolDatabase } from '../database/database'
import { auditLog, appUser } from '../database/schema/auth'
import { school } from '../database/schema/school'
import { and, count, desc, eq, gte, isNull, isNotNull, lte } from 'drizzle-orm'
import { search } from './search'
import type { AuditListInput, AuditEntry } from '../../shared/schemas/audit'
import type { Page } from '../../shared/schemas/user'
import { AppError } from '../utils/errors'
export class AuditRepository {
  constructor(private readonly db: SchoolDatabase) {}
  list(schoolId: string, input: AuditListInput): Page<AuditEntry> {
    const actor = and(eq(appUser.id, auditLog.userId), eq(appUser.schoolId, schoolId))
    // ponytail: literal search scans the school/date range; use FTS only if measured slow.
    const where = and(
      eq(auditLog.schoolId, schoolId),
      input.action ? eq(auditLog.action, input.action) : undefined,
      input.from
        ? gte(auditLog.createdAt, new Date(`${input.from}T00:00:00.000+07:00`).toISOString())
        : undefined,
      input.to
        ? lte(auditLog.createdAt, new Date(`${input.to}T23:59:59.999+07:00`).toISOString())
        : undefined,
      input.actor === 'system'
        ? isNull(auditLog.userId)
        : input.actor === 'user'
          ? isNotNull(auditLog.userId)
          : undefined,
      search(
        [auditLog.action, auditLog.entityType, auditLog.entityId, appUser.username],
        input.search,
      ),
    )
    // Deliberately do not select, parse or serialize old_data/new_data.
    const items = this.db
      .select({
        id: auditLog.id,
        userId: auditLog.userId,
        username: appUser.username,
        action: auditLog.action,
        entityType: auditLog.entityType,
        entityId: auditLog.entityId,
        createdAt: auditLog.createdAt,
      })
      .from(auditLog)
      .leftJoin(appUser, actor)
      .where(where)
      .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
      .limit(input.pageSize)
      .offset((input.page - 1) * input.pageSize)
      .all()
    const total = this.db
      .select({ n: count() })
      .from(auditLog)
      .leftJoin(appUser, actor)
      .where(where)
      .get()!.n
    return { items, total, page: input.page, pageSize: input.pageSize }
  }
  append(
    userId: string | null,
    action: string,
    entityType: string,
    entityId: string,
    oldData: Record<string, unknown> | null,
    newData: Record<string, unknown> | null,
  ) {
    const actorSchool = userId
      ? this.db.select({ id: appUser.schoolId }).from(appUser).where(eq(appUser.id, userId)).get()
          ?.id
      : undefined
    const schoolId =
      entityType === 'school'
        ? this.db.select({ id: school.id }).from(school).where(eq(school.id, entityId)).get()?.id
        : actorSchool
    if (!schoolId || (userId !== null && (!actorSchool || actorSchool !== schoolId)))
      throw new AppError('FORBIDDEN', 'ไม่สามารถระบุโรงเรียนของประวัติการเปลี่ยนแปลง')
    this.db
      .insert(auditLog)
      .values({
        id: randomUUID(),
        schoolId,
        userId,
        action,
        entityType,
        entityId,
        oldData: oldData ? JSON.stringify(oldData) : null,
        newData: newData ? JSON.stringify(newData) : null,
        createdAt: new Date().toISOString(),
      })
      .run()
  }
}
