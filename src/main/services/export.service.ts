import type { SchoolDatabase } from '../database/database'
import type { AuthService } from './auth.service'
import { ProfileRepository } from '../repositories/profile.repository'
import { AcademicRepository } from '../repositories/academic.repository'
import { ExportRepository } from '../repositories/export.repository'
import { AuditRepository } from '../repositories/audit.repository'
import { exportSchema, exportDomains, type ExportInput } from '../../shared/schemas/export'
import { AppError } from '../utils/errors'
import { schoolDate } from './enrollment-rules'
import { randomUUID } from 'node:crypto'
export class ExportService {
  constructor(
    private readonly db: SchoolDatabase,
    private readonly auth: AuthService,
  ) {}
  authorize(sender: number, raw: ExportInput) {
    const input = exportSchema.parse(raw),
      domain = exportDomains[input.kind],
      supported = domain === 'billing' ? (['school'] as const) : (['school', 'assigned'] as const)
    const read = this.auth.authorize(sender, `${domain}.read`, [...supported]),
      write = this.auth.authorize(sender, `${domain}.export`, [...supported])
    let employeeId: string | undefined
    if (!read.scopes.includes('school') || !write.scopes.includes('school')) {
      employeeId = new ProfileRepository(this.db).employeeId(read.user.id) ?? undefined
      const employee = employeeId ? new AcademicRepository(this.db).employee(employeeId) : undefined
      if (
        !employeeId ||
        !employee?.active ||
        employee.status !== 'active' ||
        employee.schoolId !== read.user.schoolId
      )
        throw new AppError('FORBIDDEN', 'ต้องมีประวัติบุคลากรที่เปิดใช้งาน')
    }
    return { userId: read.user.id, schoolId: read.user.schoolId, employeeId }
  }
  prepare(sender: number, raw: ExportInput) {
    const input = exportSchema.parse(raw),
      scope = this.authorize(sender, input),
      date = schoolDate()
    const table = this.db.transaction((db) =>
      new ExportRepository(db).rows(scope.schoolId, input, date, scope.employeeId),
    )
    if (table.rows.length > 10000)
      throw new AppError('CONFLICT', 'ผลลัพธ์เกิน 10,000 แถว กรุณาจำกัดการค้นหาหรือช่วงวันที่')
    return { input, scope, table }
  }
  audit(scope: ReturnType<ExportService['authorize']>, input: ExportInput, rows: number) {
    new AuditRepository(this.db).append(
      scope.userId,
      'export.request',
      'export',
      randomUUID(),
      null,
      {
        kind: input.kind,
        format: input.format,
        rows,
        from: input.from ?? null,
        to: input.to ?? null,
        includeHistory: input.includeHistory,
        scope: scope.employeeId ? 'assigned' : 'school',
      },
    )
  }
}
