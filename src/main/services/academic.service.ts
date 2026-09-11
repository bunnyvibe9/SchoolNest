import { randomUUID } from 'node:crypto'
import type { SchoolDatabase } from '../database/database'
import { AuthService } from './auth.service'
import { AcademicRepository } from '../repositories/academic.repository'
import { ProfileRepository } from '../repositories/profile.repository'
import { AuditRepository } from '../repositories/audit.repository'
import {
  academicSchemas,
  academicListSchema,
  saveAcademicSchema,
  academicKindSchema,
  academicIdSchema,
  type AcademicItem,
  type AcademicKind,
  type AcademicListInput,
  type SaveAcademicInput,
} from '../../shared/schemas/academic'
import { AppError } from '../utils/errors'
import { saveCalendar, saveCatalog, assertRule } from './academic-rules'
import { saveTeaching } from './teaching-rules'

function item(
  kind: AcademicKind,
  row: { id: string; updatedAt: string } & Record<string, unknown>,
): AcademicItem {
  const schema = academicSchemas[kind]
  const data = schema.parse(
    Object.fromEntries(Object.keys(schema.shape).map((key) => [key, row[key]])),
  )
  // Runtime validation enforces the correspondence between the discriminant and data.
  return {
    kind,
    id: row.id,
    updatedAt: row.updatedAt,
    data,
    label: typeof row.subjectName === 'string' ? row.subjectName : undefined,
    context:
      [row.classroomName, row.yearName, row.semesterName]
        .filter((value) => typeof value === 'string')
        .join(' / ') || undefined,
  } as AcademicItem
}
function reference(row: { id: string } & Record<string, unknown>) {
  return {
    id: row.id,
    label: [
      row.code ?? row.employeeCode,
      row.name ??
        row.nameTh ??
        row.subjectName ??
        `${row.firstName ?? ''} ${row.lastName ?? ''}`.trim(),
      row.classroomName,
      row.yearName,
      row.semesterName,
    ]
      .filter(Boolean)
      .join(' '),
    parentId: 'academicYearId' in row ? String(row.academicYearId) : undefined,
  }
}
export class AcademicService {
  constructor(
    private readonly db: SchoolDatabase,
    private readonly auth: AuthService,
  ) {}
  readScope(senderId: number, kind: AcademicKind, lookup = false) {
    academicKindSchema.parse(kind)
    const actor = this.auth.requireUser(senderId)
    const permissions =
      kind === 'employee'
        ? lookup
          ? (['employee.read', 'academic.read', 'user.manage'] as const)
          : (['employee.read'] as const)
        : lookup && ['year', 'classroom'].includes(kind)
          ? (['academic.read', 'student.update'] as const)
          : lookup && kind === 'course'
            ? (['academic.read', 'grade.read', 'grade.manage'] as const)
            : (['academic.read'] as const)
    const permission =
      permissions.find((code) => this.auth.canGrant(senderId, code, 'school')) ??
      permissions.find((code) => actor.permissions.includes(code))
    if (!permission) throw new AppError('FORBIDDEN', 'คุณไม่มีสิทธิ์ดูรายการนี้')
    const { user, scopes } = this.auth.authorize(senderId, permission, ['school', 'assigned'])
    if (scopes.includes('school')) return { schoolId: user.schoolId, employeeId: undefined }
    const employeeId = new ProfileRepository(this.db).employeeId(user.id)
    const employee = employeeId ? new AcademicRepository(this.db).employee(employeeId) : undefined
    if (
      !employeeId ||
      !employee?.active ||
      employee.status !== 'active' ||
      employee.schoolId !== user.schoolId
    )
      throw new AppError('FORBIDDEN', 'ต้องมีประวัติบุคลากรที่เปิดใช้งานเพื่อดูงานที่ได้รับมอบหมาย')
    return { schoolId: user.schoolId, employeeId }
  }
  list(senderId: number, kind: AcademicKind, raw: AcademicListInput) {
    const scope = this.readScope(senderId, kind)
    const query = academicListSchema.parse(raw)
    const page = new AcademicRepository(this.db).list(kind, scope.schoolId, query, scope.employeeId)
    return {
      items: page.rows.map((row) => item(kind, row)),
      total: page.total,
      page: query.page,
      pageSize: query.pageSize,
    }
  }
  get(senderId: number, kind: AcademicKind, raw: { id: string }): AcademicItem {
    const scope = this.readScope(senderId, kind)
    const { id } = academicIdSchema.parse(raw)
    const row = new AcademicRepository(this.db).list(
      kind,
      scope.schoolId,
      { page: 1, pageSize: 1, search: '' },
      scope.employeeId,
      id,
    ).rows[0]
    if (!row) throw new AppError('NOT_FOUND', 'ไม่พบรายการที่คุณมีสิทธิ์เข้าถึง')
    return item(kind, row)
  }
  references(senderId: number, kind: AcademicKind, raw: AcademicListInput) {
    const scope = this.readScope(senderId, kind, true)
    const query = academicListSchema.parse(raw)
    const page = new AcademicRepository(this.db).list(kind, scope.schoolId, query, scope.employeeId)
    return {
      items: page.rows.map(reference),
      total: page.total,
      page: query.page,
      pageSize: query.pageSize,
    }
  }
  reference(senderId: number, kind: AcademicKind, id: string) {
    const scope = this.readScope(senderId, kind, true)
    academicIdSchema.parse({ id })
    const row = new AcademicRepository(this.db).list(
      kind,
      scope.schoolId,
      { page: 1, pageSize: 1, search: '' },
      scope.employeeId,
      id,
    ).rows[0]
    if (!row) throw new AppError('NOT_FOUND', 'ไม่พบรายการอ้างอิงที่คุณมีสิทธิ์เข้าถึง')
    return reference(row)
  }
  schemes(senderId: number) {
    const { user } = this.auth.authorize(senderId, 'academic.read')
    return new AcademicRepository(this.db).schemes(user.schoolId)
  }
  private find(repository: AcademicRepository, kind: AcademicKind, schoolId: string, id: string) {
    if (kind === 'semester') {
      const row = repository.term(id)
      return row && repository.year(row.academicYearId)?.schoolId === schoolId ? row : undefined
    }
    const row =
      kind === 'year'
        ? repository.year(id)
        : kind === 'level'
          ? repository.level(id)
          : kind === 'subject'
            ? repository.subject(id)
            : kind === 'classroom'
              ? repository.room(id)
              : kind === 'employee'
                ? repository.employee(id)
                : repository.course(id)
    return row?.schoolId === schoolId ? row : undefined
  }
  save(senderId: number, raw: SaveAcademicInput): AcademicItem {
    const input = saveAcademicSchema.parse(raw)
    const { user } = this.auth.authorize(
      senderId,
      input.kind === 'employee' ? 'employee.manage' : 'academic.manage',
    )
    return this.db.transaction(
      (db) => {
        const repository = new AcademicRepository(db)
        const previous = input.id
          ? this.find(repository, input.kind, user.schoolId, input.id)
          : undefined
        if (input.id && !previous) throw new AppError('NOT_FOUND', 'ไม่พบรายการในโรงเรียนนี้')
        if (previous)
          assertRule(
            previous.updatedAt === input.expectedUpdatedAt,
            'ข้อมูลถูกเปลี่ยนแล้ว กรุณาโหลดใหม่ก่อนบันทึก',
          )
        const id = input.id ?? randomUUID()
        const now = new Date(
          Math.max(Date.now(), previous ? Date.parse(previous.updatedAt) + 1 : 0),
        ).toISOString()
        const context = { db, repository, schoolId: user.schoolId, id, now, exists: !!previous }
        if (input.kind === 'year' || input.kind === 'semester') saveCalendar(input, context)
        else if (input.kind === 'employee' || input.kind === 'course') saveTeaching(input, context)
        else saveCatalog(input, context)
        new AuditRepository(db).append(
          user.id,
          `${input.kind}.${previous ? 'update' : 'create'}`,
          input.kind,
          id,
          previous ? { active: previous.active } : null,
          { active: input.data.active },
        )
        return { kind: input.kind, id, updatedAt: now, data: input.data } as AcademicItem
      },
      { behavior: 'immediate' },
    )
  }
}
