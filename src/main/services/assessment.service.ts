import { ScoresRepository } from '../repositories/scores.repository'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { SchoolDatabase } from '../database/database'
import type { AuthService } from './auth.service'
import { AssessmentRepository } from '../repositories/assessment.repository'
import { ProfileRepository } from '../repositories/profile.repository'
import { AcademicRepository } from '../repositories/academic.repository'
import { AuditRepository } from '../repositories/audit.repository'
import { AppError } from '../utils/errors'
import { assertRule, owned } from './academic-rules'
import {
  assessmentListSchema,
  assessmentSaveSchema,
  assessmentWeightTotal,
  type AssessmentListInput,
  type AssessmentSaveInput,
  type AssessmentItem,
} from '../../shared/schemas/assessment'
function item(row: NonNullable<ReturnType<AssessmentRepository['find']>>): AssessmentItem {
  return {
    id: row.id,
    courseId: row.courseId,
    name: row.name,
    description: row.description,
    maxScore: row.maxScore.toFixed(2),
    weight: row.weight.toFixed(2),
    sortOrder: row.sortOrder,
    active: row.active,
    updatedAt: row.updatedAt,
  }
}
export class AssessmentService {
  constructor(
    private readonly db: SchoolDatabase,
    private readonly auth: AuthService,
  ) {}
  scope(senderId: number, permission: 'grade.read' | 'grade.manage') {
    const { user, scopes } = this.auth.authorize(senderId, permission, ['school', 'assigned'])
    if (scopes.includes('school')) return { user, employeeId: undefined }
    const employeeId = new ProfileRepository(this.db).employeeId(user.id),
      employee = employeeId ? new AcademicRepository(this.db).employee(employeeId) : undefined
    if (
      !employeeId ||
      !employee?.active ||
      employee.status !== 'active' ||
      employee.schoolId !== user.schoolId
    )
      throw new AppError('FORBIDDEN', 'ต้องมีประวัติบุคลากรที่เปิดใช้งาน')
    return { user, employeeId }
  }
  private course(r: AssessmentRepository, schoolId: string, id: string, employeeId?: string) {
    const row = r.course(schoolId, id, employeeId)
    if (!row) throw new AppError('NOT_FOUND', 'ไม่พบรายวิชาที่คุณมีสิทธิ์เข้าถึง')
    return row
  }
  list(senderId: number, raw: AssessmentListInput) {
    const input = assessmentListSchema.parse(raw),
      { user, employeeId } = this.scope(senderId, 'grade.read'),
      r = new AssessmentRepository(this.db)
    this.course(r, user.schoolId, input.courseId, employeeId)
    const page = r.list(input)
    return {
      ...page,
      items: page.items.map(item),
      activeWeight: (assessmentWeightTotal(r.activeWeights(input.courseId)) / 100).toFixed(2),
    }
  }
  get(senderId: number, id: string) {
    z.uuid().parse(id)
    const { user, employeeId } = this.scope(senderId, 'grade.read'),
      r = new AssessmentRepository(this.db),
      row = r.find(id)
    if (!row || !r.course(user.schoolId, row.courseId, employeeId))
      throw new AppError('NOT_FOUND', 'ไม่พบรายการประเมินที่คุณมีสิทธิ์เข้าถึง')
    return item(row)
  }
  save(senderId: number, raw: AssessmentSaveInput) {
    const input = assessmentSaveSchema.parse(raw),
      { user, employeeId } = this.scope(senderId, 'grade.manage')
    return this.db.transaction(
      (db) => {
        const r = new AssessmentRepository(db),
          a = new AcademicRepository(db),
          offering = this.course(r, user.schoolId, input.courseId, employeeId),
          previous = input.id ? r.find(input.id) : undefined
        if (input.id && (!previous || previous.courseId !== input.courseId))
          throw new AppError('NOT_FOUND', 'ไม่พบรายการประเมินในรายวิชานี้')
        const scores = new ScoresRepository(db)
        assertRule(
          !scores.current(input.courseId),
          'ต้องเปิดแก้ไขผลการเรียนก่อนเปลี่ยนรายการประเมิน',
        )
        if (previous && scores.activeSheet(previous.id))
          assertRule(
            Number(input.maxScore) === previous.maxScore,
            'มีใบคะแนนแล้ว กรุณายกเลิกใบคะแนนก่อนเปลี่ยนคะแนนเต็ม',
          )
        if (previous)
          assertRule(
            previous.updatedAt === input.expectedUpdatedAt,
            'ข้อมูลถูกเปลี่ยนแล้ว กรุณาโหลดใหม่',
          )
        if (input.active) {
          assertRule(offering.active, 'รายวิชาถูกปิดใช้งานแล้ว')
          const term = a.term(offering.semesterId)!
          assertRule(term.active, 'ภาคเรียนถูกปิดใช้งานแล้ว')
          owned(a.year(term.academicYearId), user.schoolId, true)
          assertRule(
            assessmentWeightTotal([
              ...r.activeWeights(input.courseId, input.id),
              Number(input.weight),
            ]) <= 10000,
            'น้ำหนักรวมของรายการที่เปิดใช้งานต้องไม่เกิน 100%',
          )
        }
        const { id: providedId, expectedUpdatedAt, ...data } = input
        const id = providedId ?? randomUUID(),
          now = new Date(
            Math.max(Date.now(), expectedUpdatedAt ? Date.parse(expectedUpdatedAt) + 1 : 0),
          ).toISOString()
        r.save(id, data, now, !!previous)
        new AuditRepository(db).append(
          user.id,
          `assessment.${previous ? 'update' : 'create'}`,
          'assessment',
          id,
          previous ? { ...item(previous) } : null,
          data,
        )
        return item(r.find(id)!)
      },
      { behavior: 'immediate' },
    )
  }
}
