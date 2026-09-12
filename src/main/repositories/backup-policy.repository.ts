import { eq } from 'drizzle-orm'
import type { SchoolDatabase } from '../database/database'
import { appSetting } from '../database/schema/school'
import { nextVersion } from './version'
import type { BackupPolicy } from '../../shared/schemas/backup-policy'
export class BackupPolicyRepository {
  constructor(private readonly db: SchoolDatabase) {}
  get(): BackupPolicy {
    const row = this.db.select().from(appSetting).where(eq(appSetting.key, 'backup.enabled')).get()
    // Missing/invalid flags must never silently disable data protection.
    return {
      enabled: row?.value !== 'false',
      updatedAt: row?.updatedAt ?? null,
      invalid: !!row && !['true', 'false'].includes(row.value),
    }
  }
  save(enabled: boolean) {
    this.db
      .insert(appSetting)
      .values({
        key: 'backup.enabled',
        value: String(enabled),
        updatedAt: new Date().toISOString(),
      })
      .onConflictDoUpdate({
        target: appSetting.key,
        set: { value: String(enabled), updatedAt: nextVersion(appSetting.updatedAt) },
      })
      .run()
    return this.get()
  }
}
