import type { SchoolDatabase } from '../database/database'
import { school, appSetting } from '../database/schema/school'
import { academicYear, semester } from '../database/schema/academic'
import { appUser, role, permission, rolePermission, userRole } from '../database/schema/auth'
import { gradingScheme, gradingSchemeItem } from '../database/schema/grade'
export interface SetupRecords {
  grading: {
    scheme: typeof gradingScheme.$inferInsert
    items: (typeof gradingSchemeItem.$inferInsert)[]
  }
  school: typeof school.$inferInsert
  year: typeof academicYear.$inferInsert
  semester: typeof semester.$inferInsert
  user: typeof appUser.$inferInsert
  roles: (typeof role.$inferInsert)[]
  permissions: (typeof permission.$inferInsert)[]
  grants: (typeof rolePermission.$inferInsert)[]
  userRole: typeof userRole.$inferInsert
  settings: (typeof appSetting.$inferInsert)[]
}
export class SetupRepository {
  constructor(private readonly db: SchoolDatabase) {}
  insert(records: SetupRecords) {
    this.db.insert(school).values(records.school).run()
    this.db.insert(gradingScheme).values(records.grading.scheme).run()
    this.db.insert(gradingSchemeItem).values(records.grading.items).run()
    this.db.insert(academicYear).values(records.year).run()
    this.db.insert(semester).values(records.semester).run()
    this.db.insert(appUser).values(records.user).run()
    this.db.insert(role).values(records.roles).run()
    this.db.insert(permission).values(records.permissions).run()
    this.db.insert(rolePermission).values(records.grants).run()
    this.db.insert(userRole).values(records.userRole).run()
    this.db.insert(appSetting).values(records.settings).run()
  }
}
