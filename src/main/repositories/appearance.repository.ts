import { eq } from 'drizzle-orm'
import type { SchoolDatabase } from '../database/database'
import { appSetting } from '../database/schema/school'
import { nextVersion } from './version'
import { themeSchema, type AppearancePreference } from '../../shared/schemas/appearance'
export class AppearanceRepository {
  constructor(private readonly db: SchoolDatabase) {}
  get(userId: string): AppearancePreference {
    const row = this.db
      .select()
      .from(appSetting)
      .where(eq(appSetting.key, `appearance.user.${userId}`))
      .get()
    const parsed = themeSchema.safeParse(row?.value)
    return { theme: parsed.success ? parsed.data : null, updatedAt: row?.updatedAt ?? null }
  }
  save(userId: string, theme: NonNullable<AppearancePreference['theme']>) {
    this.db
      .insert(appSetting)
      .values({
        key: `appearance.user.${userId}`,
        value: theme,
        updatedAt: new Date().toISOString(),
      })
      .onConflictDoUpdate({
        target: appSetting.key,
        set: { value: theme, updatedAt: nextVersion(appSetting.updatedAt) },
      })
      .run()
    return this.get(userId)
  }
}
