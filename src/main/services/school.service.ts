import type { SchoolDatabase } from '../database/database'
import { SchoolRepository } from '../repositories/school.repository'
import { AuditRepository } from '../repositories/audit.repository'
import { AuthService } from './auth.service'
import { AppError } from '../utils/errors'
import { schoolUpdateSchema, type SchoolUpdateInput } from '../../shared/schemas/school'
export class SchoolService {
  constructor(
    private readonly db: SchoolDatabase,
    private readonly auth: AuthService,
  ) {}
  get(senderId: number) {
    const { user } = this.auth.authorize(senderId, 'school.read')
    const result = new SchoolRepository(this.db).findById(user.schoolId)
    if (!result) throw new AppError('NOT_FOUND', 'ไม่พบโรงเรียน')
    return result
  }
  update(senderId: number, raw: SchoolUpdateInput) {
    const { user } = this.auth.authorize(senderId, 'school.manage')
    const { expectedUpdatedAt, ...input } = schoolUpdateSchema.parse(raw)
    return this.db.transaction(
      (tx) => {
        const repository = new SchoolRepository(tx)
        const previous = repository.findById(user.schoolId)
        if (!previous) throw new AppError('NOT_FOUND', 'ไม่พบโรงเรียน')
        if (previous.updatedAt !== expectedUpdatedAt)
          throw new AppError('CONFLICT', 'ข้อมูลถูกแก้ไขแล้ว กรุณาโหลดข้อมูลใหม่ก่อนบันทึก')
        repository.update(user.schoolId, input)
        new AuditRepository(tx).append(
          user.id,
          'settings.update',
          'school',
          user.schoolId,
          { code: previous.code, nameTh: previous.nameTh },
          { code: input.code, nameTh: input.nameTh },
        )
        return repository.findById(user.schoolId)!
      },
      { behavior: 'immediate' },
    )
  }
}
