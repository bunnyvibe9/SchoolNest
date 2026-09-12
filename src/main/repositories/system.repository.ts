import { and, eq } from 'drizzle-orm'
import type { SchoolDatabase } from '../database/database'
import { appSetting, school } from '../database/schema/school'
import { academicYear, semester } from '../database/schema/academic'

export class SystemRepository {
  constructor(private readonly db: SchoolDatabase) {}
  schoolIds() {
    return this.db
      .select({ id: school.id })
      .from(school)
      .limit(2)
      .all()
      .map((row) => row.id)
  }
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
