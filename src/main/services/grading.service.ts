import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { SchoolDatabase } from '../database/database'
import type { AuthService } from './auth.service'
import { GradingRepository } from '../repositories/grading.repository'
import { AuditRepository } from '../repositories/audit.repository'
import { AppError } from '../utils/errors'
import { assertRule } from './academic-rules'
import {
  gradingListSchema,
  gradingSaveSchema,
  type GradingListInput,
  type GradingSaveInput,
} from '../../shared/schemas/grading'
export class GradingService {
  constructor(
    private readonly db: SchoolDatabase,
    private readonly auth: AuthService,
  ) {}
  list(sender: number, raw: GradingListInput) {
    const { user } = this.auth.authorize(sender, 'academic.manage')
    return new GradingRepository(this.db).list(user.schoolId, gradingListSchema.parse(raw))
  }
  private details(r: GradingRepository, schoolId: string, id: string) {
    const row = r.find(schoolId, id)
    if (!row) throw new AppError('NOT_FOUND', 'ไม่พบเกณฑ์การให้เกรด')
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      active: row.active,
      updatedAt: row.updatedAt,
      ranges: r.ranges(id),
      locked: r.locked(id),
    }
  }
  get(sender: number, id: string) {
    const { user } = this.auth.authorize(sender, 'academic.manage')
    z.uuid().parse(id)
    return this.details(new GradingRepository(this.db), user.schoolId, id)
  }
  save(sender: number, raw: GradingSaveInput) {
    const { user } = this.auth.authorize(sender, 'academic.manage'),
      input = gradingSaveSchema.parse(raw)
    return this.db.transaction(
      (db) => {
        const r = new GradingRepository(db),
          previous = input.id ? this.details(r, user.schoolId, input.id) : null
        if (previous) {
          assertRule(
            previous.updatedAt === input.expectedUpdatedAt,
            'ข้อมูลถูกเปลี่ยนแล้ว กรุณาโหลดใหม่',
          )
          assertRule(
            !previous.locked,
            'มีผลการเรียนที่สรุปแล้ว ให้สร้างเกณฑ์ใหม่หรือเปิดแก้ไขทุกรายวิชาที่ใช้เกณฑ์นี้ก่อน',
          )
          if (!input.active)
            assertRule(!r.activeCourses(previous.id), 'กรุณาปิดรายวิชาที่ใช้เกณฑ์นี้ก่อน')
        }
        const id = input.id ?? randomUUID(),
          now = new Date(
            Math.max(Date.now(), previous ? Date.parse(previous.updatedAt) + 1 : 0),
          ).toISOString()
        r.save(user.schoolId, id, input, now)
        const result = this.details(r, user.schoolId, id)
        new AuditRepository(db).append(
          user.id,
          previous ? 'grading.update' : 'grading.create',
          'grading_scheme',
          id,
          previous ? { ...previous } : null,
          { ...result },
        )
        return result
      },
      { behavior: 'immediate' },
    )
  }
}
