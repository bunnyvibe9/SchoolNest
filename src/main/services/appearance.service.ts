import type { SchoolDatabase } from '../database/database'
import type { AuthService } from './auth.service'
import { AppearanceRepository } from '../repositories/appearance.repository'
import { AuditRepository } from '../repositories/audit.repository'
import { AppError } from '../utils/errors'
import {
  appearanceOwnerSchema,
  appearanceSaveSchema,
  type AppearanceOwner,
  type AppearanceInput,
} from '../../shared/schemas/appearance'
export class AppearanceService {
  constructor(
    private readonly db: SchoolDatabase,
    private readonly auth: AuthService,
  ) {}
  private owner(sender: number, userId: string) {
    const user = this.auth.requireUser(sender)
    if (user.id !== userId) throw new AppError('FORBIDDEN', 'บัญชีเปลี่ยน กรุณาโหลดรูปแบบสีใหม่')
    return user
  }
  get(sender: number, raw: AppearanceOwner) {
    const input = appearanceOwnerSchema.parse(raw)
    this.owner(sender, input.userId)
    return new AppearanceRepository(this.db).get(input.userId)
  }
  save(sender: number, raw: AppearanceInput) {
    const input = appearanceSaveSchema.parse(raw)
    const user = this.owner(sender, input.userId)
    return this.db.transaction(
      (tx) => {
        const repository = new AppearanceRepository(tx),
          previous = repository.get(user.id)
        if (previous.updatedAt !== input.expectedUpdatedAt)
          throw new AppError('CONFLICT', 'รูปแบบสีถูกแก้ไขแล้ว กรุณาโหลดใหม่')
        const result = repository.save(user.id, input.theme)
        new AuditRepository(tx).append(
          user.id,
          'appearance.update',
          'app_user',
          user.id,
          { theme: previous.theme },
          { theme: result.theme },
        )
        return result
      },
      { behavior: 'immediate' },
    )
  }
}
