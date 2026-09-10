import { randomUUID } from 'node:crypto'
import type { SchoolDatabase } from '../database/database'
import { defaultGrants, defaultRoles, permissionCatalog } from '../../shared/permissions'
import { setupSchema, type SetupInput } from '../../shared/schemas/setup'
import { SystemRepository } from '../repositories/system.repository'
import { SetupRepository, type SetupRecords } from '../repositories/setup.repository'
import { AuditRepository } from '../repositories/audit.repository'
import { hashPassword } from '../utils/password'
import { AppError } from '../utils/errors'
import { defaultGradingRecords } from './default-grading'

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
      const now = new Date().toISOString(),
        stamps = { createdAt: now, updatedAt: now }
      const schoolId = randomUUID(),
        yearId = randomUUID(),
        semesterId = randomUUID(),
        adminId = randomUUID()
      const roles = defaultRoles.map((code) => ({
        id: randomUUID(),
        schoolId,
        code,
        name: code,
        ...stamps,
      }))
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
      const records: SetupRecords = {
        grading: defaultGradingRecords(schoolId, now),
        school: { id: schoolId, ...input.school, ...stamps },
        year: { id: yearId, schoolId, ...input.academicYear, isCurrent: true, ...stamps },
        semester: {
          id: semesterId,
          academicYearId: yearId,
          ...input.semester,
          isCurrent: true,
          ...stamps,
        },
        user: { id: adminId, schoolId, username: input.admin.username, passwordHash, ...stamps },
        roles,
        permissions: Object.entries(permissionCatalog).map(([code, name]) => ({ code, name })),
        grants: roles.flatMap((role) =>
          defaultGrants(role.code).map((grant) => ({
            roleId: role.id,
            permissionCode: grant.code,
            scope: grant.scope,
          })),
        ),
        userRole: {
          userId: adminId,
          roleId: roles.find((role) => role.code === 'super_admin')!.id,
        },
        settings: Object.entries(settings).map(([key, value]) => ({ key, value, updatedAt: now })),
      }
      this.db.transaction(
        (tx) => {
          if (new SystemRepository(tx).isInitialized())
            throw new AppError('CONFLICT', 'ตั้งค่าโรงเรียนแล้ว')
          new SetupRepository(tx).insert(records)
          new AuditRepository(tx).append(adminId, 'settings.update', 'school', schoolId, null, {
            setupCompleted: true,
          })
        },
        { behavior: 'immediate' },
      )
    } finally {
      this.pending = false
    }
  }
}
