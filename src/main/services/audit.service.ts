import type { SchoolDatabase } from '../database/database'
import type { AuthService } from './auth.service'
import { AuditRepository } from '../repositories/audit.repository'
import { auditListSchema, type AuditListInput } from '../../shared/schemas/audit'
export class AuditService {
  constructor(
    private readonly db: SchoolDatabase,
    private readonly auth: AuthService,
  ) {}
  list(sender: number, raw: AuditListInput) {
    const { user } = this.auth.authorize(sender, 'audit.read')
    const input = auditListSchema.parse(raw)
    return this.db.transaction((tx) => new AuditRepository(tx).list(user.schoolId, input))
  }
}
