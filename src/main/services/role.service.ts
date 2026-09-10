import { randomUUID } from 'node:crypto'
import type { SchoolDatabase } from '../database/database'
import { AuthService } from './auth.service'
import { RoleRepository } from '../repositories/role.repository'
import { AuditRepository } from '../repositories/audit.repository'
import { AppError } from '../utils/errors'
import { roleSaveSchema, type RoleSaveInput, type RoleDetails } from '../../shared/schemas/user'
import { permissionCatalog, type PermissionCode } from '../../shared/permissions'
export class RoleService {
  constructor(
    private readonly db: SchoolDatabase,
    private readonly auth: AuthService,
  ) {}
  list(senderId: number): RoleDetails[] {
    const { user } = this.auth.authorize(senderId, 'user.manage')
    return new RoleRepository(this.db).list(user.schoolId).map((row) => ({
      ...row,
      grants: row.grants
        .filter((grant) => Object.hasOwn(permissionCatalog, grant.code))
        .map((grant) => ({ ...grant, code: grant.code as PermissionCode })),
    }))
  }
  save(senderId: number, raw: RoleSaveInput) {
    const { user } = this.auth.authorize(senderId, 'role.manage')
    const input = roleSaveSchema.parse(raw)
    if (input.grants.some((grant) => !this.auth.canGrant(senderId, grant.code, grant.scope)))
      throw new AppError('FORBIDDEN', 'ไม่สามารถมอบสิทธิ์ที่คุณไม่มี')
    const affected = this.db.transaction(
      (tx) => {
        const repository = new RoleRepository(tx)
        const previous = input.id ? repository.find(user.schoolId, input.id) : undefined
        if (input.id && !previous) throw new AppError('NOT_FOUND', 'ไม่พบบทบาท')
        if (previous?.code === 'super_admin' || (!previous && input.code === 'super_admin'))
          throw new AppError('FORBIDDEN', 'บทบาทผู้ดูแลสูงสุดเป็นสิทธิ์ระบบที่แก้ไขไม่ได้')
        if (
          previous &&
          (previous.updatedAt !== input.expectedUpdatedAt || previous.code !== input.code)
        )
          throw new AppError('CONFLICT', 'ข้อมูลถูกเปลี่ยนแล้ว หรือมีการแก้รหัสบทบาท')
        const id = input.id ?? randomUUID()
        repository.save(id, user.schoolId, input)
        new AuditRepository(tx).append(
          user.id,
          'role.update',
          'role',
          id,
          previous ? { code: previous.code } : null,
          { code: input.code, grants: input.grants },
        )
        return repository.users(id)
      },
      { behavior: 'immediate' },
    )
    for (const target of affected) this.auth.invalidateUser(target.userId)
  }
}
