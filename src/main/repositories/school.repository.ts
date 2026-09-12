import { eq } from 'drizzle-orm'
import { nextVersion } from './version'
import type { SchoolDatabase } from '../database/database'
import { school } from '../database/schema/school'
import type { SchoolUpdateInput } from '../../shared/schemas/school'
export class SchoolRepository {
  constructor(private readonly db: SchoolDatabase) {}
  findById(id: string) {
    return this.db
      .select({
        id: school.id,
        code: school.code,
        nameTh: school.nameTh,
        nameEn: school.nameEn,
        address: school.address,
        phone: school.phone,
        email: school.email,
        updatedAt: school.updatedAt,
      })
      .from(school)
      .where(eq(school.id, id))
      .get()
  }
  update(id: string, input: Omit<SchoolUpdateInput, 'expectedUpdatedAt'>) {
    this.db
      .update(school)
      .set({ ...input, updatedAt: nextVersion(school.updatedAt) })
      .where(eq(school.id, id))
      .run()
  }
}
