import { and, eq } from 'drizzle-orm'
import type { SchoolDatabase } from '../database/database'
import { appSetting, school } from '../database/schema/school'
import { academicYear, semester } from '../database/schema/academic'

export class SystemRepository {
  constructor(private readonly db: SchoolDatabase) {}
  isInitialized() {
    return (
      this.db.select().from(appSetting).where(eq(appSetting.key, 'setup.completed')).get()
        ?.value === 'true'
    )
  }
  context() {
    return {
      schoolName: this.db.select({ name: school.nameTh }).from(school).get()?.name ?? null,
      academicYear:
        this.db
          .select({ name: academicYear.name })
          .from(academicYear)
          .where(eq(academicYear.isCurrent, true))
          .get()?.name ?? null,
      semester:
        this.db
          .select({ name: semester.name })
          .from(semester)
          .innerJoin(academicYear, eq(academicYear.id, semester.academicYearId))
          .where(and(eq(semester.isCurrent, true), eq(academicYear.isCurrent, true)))
          .get()?.name ?? null,
    }
  }
}
