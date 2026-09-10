import { randomUUID } from 'node:crypto'
import type { SchoolDatabase } from '../database/database'
import { AuthService } from './auth.service'
import { UserRepository } from '../repositories/user.repository'
import { AuditRepository } from '../repositories/audit.repository'
import { ProfileRepository } from '../repositories/profile.repository'
import { AcademicRepository } from '../repositories/academic.repository'
import { StudentRepository } from '../repositories/student.repository'
import { schoolDate } from './enrollment-rules'
import { owned, assertRule } from './academic-rules'
import { AppError } from '../utils/errors'
import { hashPassword } from '../utils/password'
import { permissionCatalog, type PermissionCode } from '../../shared/permissions'
import {
  listSchema,
  profileIdsSchema,
  profileReferenceSchema,
  type ProfileIds,
  type ProfileReferenceInput,
  resetPasswordSchema,
  userCreateSchema,
  userUpdateSchema,
  type ListInput,
  type UserCreateInput,
  type UserUpdateInput,
} from '../../shared/schemas/user'

export class UserService {
  constructor(
    private readonly db: SchoolDatabase,
    private readonly auth: AuthService,
  ) {}
  list(senderId: number, raw: ListInput) {
    const { user } = this.auth.authorize(senderId, 'user.manage')
    return new UserRepository(this.db).list(user.schoolId, listSchema.parse(raw))
  }
  profileReferences(senderId: number, raw: ProfileReferenceInput) {
    const { user } = this.auth.authorize(senderId, 'user.manage')
    return new ProfileRepository(this.db).references(
      user.schoolId,
      profileReferenceSchema.parse(raw),
    )
  }
  private validateRoles(
    repository: UserRepository,
    senderId: number,
    schoolId: string,
    ids: string[],
    profile: ProfileIds,
    active = true,
  ) {
    const available = repository.roles(schoolId)
    if (ids.some((id) => !available.some((role) => role.id === id)))
      throw new AppError('VALIDATION_ERROR', 'บทบาทไม่อยู่ในโรงเรียนนี้')
    const requested = available.filter((role) => ids.includes(role.id))
    const { employeeId, studentId, guardianId } = profileIdsSchema.parse(profile)
    const students = new StudentRepository(this.db)
    if (studentId) {
      const student = students.find(studentId, schoolId, schoolDate())
      assertRule(!!student, 'ไม่พบประวัตินักเรียนในโรงเรียนนี้')
      if (active)
        assertRule(
          student.active && student.status === 'studying',
          'ประวัตินักเรียนไม่ได้เปิดใช้งานหรือไม่ได้กำลังศึกษา',
        )
    }
    if (guardianId)
      assertRule(!!students.guardian(guardianId, schoolId), 'ไม่พบประวัติผู้ปกครองในโรงเรียนนี้')
    if (requested.some((role) => role.code === 'student'))
      assertRule(!!studentId, 'บัญชีนักเรียนต้องผูกประวัตินักเรียน')
    if (requested.some((role) => role.code === 'parent'))
      assertRule(!!guardianId, 'บัญชีผู้ปกครองต้องผูกประวัติผู้ปกครอง')
    const academic = new AcademicRepository(this.db)
    if (employeeId) {
      const employee = owned(academic.employee(employeeId), schoolId, active)
      if (active) assertRule(employee.status === 'active', 'บุคลากรไม่ได้ปฏิบัติงานอยู่')
    }
    for (const role of requested.filter((role) =>
      ['teacher', 'homeroom_teacher'].includes(role.code),
    ))
      assertRule(
        !!employeeId && academic.employeeRoles(employeeId).includes(role.code),
        'บัญชีครูต้องผูกบุคลากรที่มีบทบาทการสอนตรงกัน',
      )
    this.assertCanManage(repository, senderId, ids)
  }
  private assertCanManage(repository: UserRepository, senderId: number, roleIds: string[]) {
    for (const roleId of roleIds) {
      for (const grant of repository.grants(roleId)) {
        if (
          !Object.hasOwn(permissionCatalog, grant.code) ||
          !this.auth.canGrant(senderId, grant.code as PermissionCode, grant.scope)
        )
          throw new AppError('FORBIDDEN', 'ไม่สามารถจัดการบัญชีหรือมอบสิทธิ์ที่มากกว่าสิทธิ์ของคุณ')
      }
    }
  }
  async create(senderId: number, raw: UserCreateInput) {
    this.auth.authorize(senderId, 'user.manage')
    const { password, ...input } = userCreateSchema.parse(raw)
    const hash = await hashPassword(password)
    const { user } = this.auth.authorize(senderId, 'user.manage')
    return this.db.transaction(
      (tx) => {
        const repository = new UserRepository(tx)
        const profile = profileIdsSchema.parse({
          employeeId: input.employeeId ?? null,
          studentId: input.studentId ?? null,
          guardianId: input.guardianId ?? null,
        })
        this.validateRoles(repository, senderId, user.schoolId, input.roleIds, profile)
        if (repository.usernameExists(input.username))
          throw new AppError('CONFLICT', 'ชื่อผู้ใช้นี้ถูกใช้งานแล้ว')
        const id = randomUUID()
        repository.create(id, user.schoolId, input, hash)
        new ProfileRepository(tx).set(id, profile)
        new AuditRepository(tx).append(user.id, 'user.create', 'app_user', id, null, {
          username: input.username,
          roleIds: input.roleIds,
          ...profile,
        })
        return repository.find(user.schoolId, id)!
      },
      { behavior: 'immediate' },
    )
  }
  update(senderId: number, raw: UserUpdateInput) {
    const { user } = this.auth.authorize(senderId, 'user.manage')
    const input = userUpdateSchema.parse(raw)
    const result = this.db.transaction(
      (tx) => {
        const repository = new UserRepository(tx)
        const previous = repository.find(user.schoolId, input.id)
        if (!previous) throw new AppError('NOT_FOUND', 'ไม่พบผู้ใช้')
        this.assertCanManage(repository, senderId, previous.roleIds)
        if (previous.updatedAt !== input.expectedUpdatedAt)
          throw new AppError('CONFLICT', 'ข้อมูลถูกเปลี่ยนแล้ว กรุณาโหลดใหม่')
        const superRole = repository
          .roles(user.schoolId)
          .find((role) => role.code === 'super_admin')!
        if (previous.roleIds.includes(superRole.id))
          this.auth.authorize(senderId, 'security.manage')
        const profile = profileIdsSchema.parse({
          employeeId: input.employeeId === undefined ? previous.employeeId : input.employeeId,
          studentId: input.studentId === undefined ? previous.studentId : input.studentId,
          guardianId: input.guardianId === undefined ? previous.guardianId : input.guardianId,
        })
        this.validateRoles(
          repository,
          senderId,
          user.schoolId,
          input.roleIds,
          profile,
          input.active,
        )
        if (
          previous.active &&
          previous.roleIds.includes(superRole.id) &&
          (!input.active || !input.roleIds.includes(superRole.id)) &&
          repository.activeSuperAdmins(user.schoolId) <= 1
        )
          throw new AppError('CONFLICT', 'ต้องมีผู้ดูแลระบบสูงสุดที่ใช้งานได้อย่างน้อยหนึ่งคน')
        repository.update(input)
        new ProfileRepository(tx).set(input.id, profile)
        new AuditRepository(tx).append(
          user.id,
          'user.update',
          'app_user',
          input.id,
          {
            active: previous.active,
            roleIds: previous.roleIds,
            employeeId: previous.employeeId,
            studentId: previous.studentId,
            guardianId: previous.guardianId,
          },
          {
            active: input.active,
            roleIds: input.roleIds,
            ...profile,
          },
        )
        return repository.find(user.schoolId, input.id)!
      },
      { behavior: 'immediate' },
    )
    this.auth.invalidateUser(input.id)
    return result
  }
  async resetPassword(senderId: number, raw: { id: string; password: string }) {
    this.auth.authorize(senderId, 'user.manage')
    const input = resetPasswordSchema.parse(raw)
    const hash = await hashPassword(input.password)
    const { user } = this.auth.authorize(senderId, 'user.manage')
    this.db.transaction(
      (tx) => {
        const repository = new UserRepository(tx)
        const target = repository.find(user.schoolId, input.id)
        if (!target) throw new AppError('NOT_FOUND', 'ไม่พบผู้ใช้')
        this.assertCanManage(repository, senderId, target.roleIds)
        const superRole = repository
          .roles(user.schoolId)
          .find((role) => role.code === 'super_admin')!
        if (target.roleIds.includes(superRole.id)) this.auth.authorize(senderId, 'security.manage')
        repository.resetPassword(input.id, hash)
        new AuditRepository(tx).append(user.id, 'user.password_reset', 'app_user', input.id, null, {
          passwordChanged: true,
        })
      },
      { behavior: 'immediate' },
    )
    this.auth.invalidateUser(input.id)
  }
}
