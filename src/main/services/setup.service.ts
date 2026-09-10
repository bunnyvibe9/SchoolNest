import { randomUUID } from 'node:crypto'
import type { SchoolDatabase } from '../database/database'
import { school, appSetting } from '../database/schema/school'
import { academicYear, semester } from '../database/schema/academic'
import {
  appUser,
  role,
  permission,
  rolePermission,
  userRole,
  auditLog,
} from '../database/schema/auth'
import { defaultGrants, defaultRoles, permissionCatalog } from '../../shared/permissions'
import { setupSchema, type SetupInput } from '../../shared/schemas/setup'
import { SystemRepository } from '../repositories/system.repository'
import { hashPassword } from '../utils/password'
import { AppError } from '../utils/errors'

export class SetupService {
  private pending = false
  constructor(private readonly db: SchoolDatabase) {}
  async complete(raw: SetupInput): Promise<void> {
    const input = setupSchema.parse(raw)
    if (this.pending || new SystemRepository(this.db).isInitialized())
      throw new AppError('CONFLICT', 'ตั้งค่าโรงเรียนแล้ว ไม่สามารถตั้งค่าซ้ำได้')
    this.pending = true
    try {
      const passwordHash = await hashPassword(input.admin.password)
      this.db.transaction(
        (tx) => {
          if (new SystemRepository(tx).isInitialized())
            throw new AppError('CONFLICT', 'ตั้งค่าโรงเรียนแล้ว')
          const now = new Date().toISOString()
          const stamps = { createdAt: now, updatedAt: now }
          const schoolId = randomUUID(),
            yearId = randomUUID(),
            semesterId = randomUUID(),
            adminId = randomUUID()
          tx.insert(school)
            .values({ id: schoolId, ...input.school, ...stamps })
            .run()
          tx.insert(academicYear)
            .values({ id: yearId, schoolId, ...input.academicYear, isCurrent: true, ...stamps })
            .run()
          tx.insert(semester)
            .values({
              id: semesterId,
              academicYearId: yearId,
              ...input.semester,
              isCurrent: true,
              ...stamps,
            })
            .run()
          tx.insert(appUser)
            .values({
              id: adminId,
              schoolId,
              username: input.admin.username,
              passwordHash,
              ...stamps,
            })
            .run()
          tx.insert(permission)
            .values(Object.entries(permissionCatalog).map(([code, name]) => ({ code, name })))
            .run()
          for (const code of defaultRoles) {
            const roleId = randomUUID()
            tx.insert(role)
              .values({ id: roleId, schoolId, code, name: code, ...stamps })
              .run()
            const grants = defaultGrants(code)
            if (grants.length)
              tx.insert(rolePermission)
                .values(
                  grants.map((grant) => ({
                    roleId,
                    permissionCode: grant.code,
                    scope: grant.scope,
                  })),
                )
                .run()
            if (code === 'super_admin')
              tx.insert(userRole).values({ userId: adminId, roleId }).run()
          }
          const settings = {
            'setup.completed': 'true',
            'school.default_academic_year': yearId,
            'school.default_semester': semesterId,
            'school.timezone': 'Asia/Bangkok',
            'backup.enabled': 'true',
            'backup.keep_count': '30',
            'appearance.theme': 'light',
            language: 'th',
          }
          tx.insert(appSetting)
            .values(
              Object.entries(settings).map(([key, value]) => ({ key, value, updatedAt: now })),
            )
            .run()
          tx.insert(auditLog)
            .values({
              id: randomUUID(),
              userId: adminId,
              action: 'settings.update',
              entityType: 'school',
              entityId: schoolId,
              newData: JSON.stringify({ setupCompleted: true }),
              createdAt: now,
            })
            .run()
        },
        { behavior: 'immediate' },
      )
    } finally {
      this.pending = false
    }
  }
}
