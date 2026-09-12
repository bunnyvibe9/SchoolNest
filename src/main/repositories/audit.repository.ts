import { randomUUID } from 'node:crypto'
import type { SchoolDatabase } from '../database/database'
import { auditLog } from '../database/schema/auth'
export class AuditRepository {
  constructor(private readonly db: SchoolDatabase) {}
  append(
    userId: string | null,
    action: string,
    entityType: string,
    entityId: string,
    oldData: Record<string, unknown> | null,
    newData: Record<string, unknown> | null,
  ) {
    this.db
      .insert(auditLog)
      .values({
        id: randomUUID(),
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
