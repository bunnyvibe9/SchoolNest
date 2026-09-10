import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { SchoolDatabase } from '../database/database'
import { AuthService } from './auth.service'
import { StudentRepository } from '../repositories/student.repository'
import { EnrollmentRepository } from '../repositories/enrollment.repository'
import { ProfileRepository } from '../repositories/profile.repository'
import { AcademicRepository } from '../repositories/academic.repository'
import { AuditRepository } from '../repositories/audit.repository'
import { AppError } from '../utils/errors'
import { assertRule } from './academic-rules'
import { schoolDate } from './enrollment-rules'
import {
  guardianUpdateSchema,
  type GuardianUpdateInput,
  studentDataSchema,
  studentListSchema,
  studentSaveSchema,
  type StudentListInput,
  type StudentSaveInput,
  type StudentDetails,
} from '../../shared/schemas/student'

export class StudentService {
  constructor(
    private readonly db: SchoolDatabase,
    private readonly auth: AuthService,
  ) {}
  private scope(senderId: number) {
    const { user, scopes } = this.auth.authorize(senderId, 'student.read', ['school', 'assigned'])
    if (scopes.includes('school')) return { schoolId: user.schoolId, employeeId: undefined }
    const employeeId = new ProfileRepository(this.db).employeeId(user.id)
    const employee = employeeId ? new AcademicRepository(this.db).employee(employeeId) : undefined
    if (
      !employeeId ||
      !employee?.active ||
      employee.status !== 'active' ||
      employee.schoolId !== user.schoolId
    )
      throw new AppError('FORBIDDEN', 'ต้องมีประวัติบุคลากรที่เปิดใช้งาน')
    return { schoolId: user.schoolId, employeeId }
  }
  list(senderId: number, raw: StudentListInput) {
    const scope = this.scope(senderId)
    return new StudentRepository(this.db).list(
      scope.schoolId,
      studentListSchema.parse(raw),
      schoolDate(),
      scope.employeeId,
    )
  }
  get(senderId: number, id: string): StudentDetails {
    z.uuid().parse(id)
    const scope = this.scope(senderId)
    const r = new StudentRepository(this.db)
    const row = r.find(id, scope.schoolId, schoolDate(), scope.employeeId)
    if (!row) throw new AppError('NOT_FOUND', 'ไม่พบนักเรียนที่คุณมีสิทธิ์เข้าถึง')
    return this.details(r, row)
  }
  private details(
    r: StudentRepository,
    row: NonNullable<ReturnType<StudentRepository['find']>>,
  ): StudentDetails {
    return {
      id: row.id,
      classroomName: r.currentClassroom(row.id, schoolDate()),
      updatedAt: row.updatedAt,
      data: studentDataSchema.parse(
        Object.fromEntries(
          Object.keys(studentDataSchema.shape).map((key) => [key, row[key as keyof typeof row]]),
        ),
      ),
      guardians: r.guardians(row.id),
      enrollments: r.enrollments(row.id),
    }
  }
  guardianReferences(senderId: number, raw: StudentListInput) {
    const actor = this.auth.requireUser(senderId)
    const code = actor.permissions.includes('student.update') ? 'student.update' : 'student.create'
    const { user } = this.auth.authorize(senderId, code)
    return new StudentRepository(this.db).guardianReferences(
      user.schoolId,
      studentListSchema.parse(raw),
    )
  }
  updateGuardian(senderId: number, raw: GuardianUpdateInput) {
    const input = guardianUpdateSchema.parse(raw),
      { user } = this.auth.authorize(senderId, 'student.update')
    return this.db.transaction(
      (db) => {
        const r = new StudentRepository(db),
          previous = r.guardian(input.id, user.schoolId)
        if (!previous) throw new AppError('NOT_FOUND', 'ไม่พบผู้ปกครองในโรงเรียนนี้')
        assertRule(
          previous.updatedAt === input.expectedUpdatedAt,
          'ข้อมูลถูกเปลี่ยนแล้ว กรุณาโหลดใหม่',
        )
        const now = new Date(Math.max(Date.now(), Date.parse(previous.updatedAt) + 1)).toISOString()
        r.updateGuardian(input.id, input.data, now)
        new AuditRepository(db).append(user.id, 'guardian.update', 'guardian', input.id, null, {
          updated: true,
        })
        return null
      },
      { behavior: 'immediate' },
    )
  }
  save(senderId: number, raw: StudentSaveInput): StudentDetails {
    const input = studentSaveSchema.parse(raw)
    const { user } = this.auth.authorize(senderId, input.id ? 'student.update' : 'student.create')
    return this.db.transaction(
      (db) => {
        const r = new StudentRepository(db)
        const previous = input.id ? r.find(input.id, user.schoolId, schoolDate()) : undefined
        if (input.id && !previous) throw new AppError('NOT_FOUND', 'ไม่พบนักเรียนในโรงเรียนนี้')
        if (previous)
          assertRule(
            previous.updatedAt === input.expectedUpdatedAt,
            'ข้อมูลถูกเปลี่ยนแล้ว กรุณาโหลดใหม่',
          )
        if (!input.data.active && (!previous || previous.active))
          this.auth.authorize(senderId, 'student.delete')
        assertRule(
          !input.data.birthDate || input.data.birthDate <= schoolDate(),
          'วันเกิดต้องไม่อยู่ในอนาคต',
        )
        assertRule(
          !input.data.birthDate ||
            !input.data.admissionDate ||
            input.data.birthDate <= input.data.admissionDate,
          'วันรับเข้าต้องไม่ก่อนวันเกิด',
        )
        if (previous) {
          if (!input.data.active || input.data.status !== 'studying')
            assertRule(
              !new ProfileRepository(db).activeStudentAccounts(previous.id).length,
              'กรุณาปิดบัญชีที่ผูกกับนักเรียนนี้ก่อน',
            )
          const enrollments = new EnrollmentRepository(db).forStudent(previous.id)
          if (!input.data.active || input.data.status !== 'studying')
            assertRule(
              !enrollments.some((e) => e.status === 'active'),
              'กรุณาสิ้นสุดการลงทะเบียนก่อนเปลี่ยนสถานะนักเรียน',
            )
          if (input.data.admissionDate)
            assertRule(
              r
                .enrollments(previous.id)
                .every((e) => e.history.every((h) => h.startDate >= input.data.admissionDate!)),
              'วันรับเข้าต้องไม่หลังประวัติการลงทะเบียน',
            )
        }
        const id = input.id ?? randomUUID(),
          now = new Date(
            Math.max(Date.now(), previous ? Date.parse(previous.updatedAt) + 1 : 0),
          ).toISOString()
        r.save(id, user.schoolId, input.data, now, !!previous)
        r.deactivateLinks(id, now)
        for (const link of input.guardians) {
          const guardianId = link.guardianId ?? randomUUID()
          if (link.guardianId && !r.guardian(link.guardianId, user.schoolId))
            throw new AppError('NOT_FOUND', 'ไม่พบผู้ปกครองในโรงเรียนนี้')
          if (link.data) r.addGuardian(guardianId, user.schoolId, link.data, now)
          r.link(id, guardianId, link.relationship, link.isPrimary, now)
        }
        new AuditRepository(db).append(
          user.id,
          `student.${previous ? 'update' : 'create'}`,
          'student',
          id,
          previous ? { active: previous.active, status: previous.status } : null,
          {
            active: input.data.active,
            status: input.data.status,
            guardianCount: input.guardians.length,
          },
        )
        return this.details(r, r.find(id, user.schoolId, schoolDate())!)
      },
      { behavior: 'immediate' },
    )
  }
}
