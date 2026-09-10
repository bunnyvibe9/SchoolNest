import { AttendanceRepository } from '../repositories/attendance.repository'
import { randomUUID } from 'node:crypto'
import type { SchoolDatabase } from '../database/database'
import type { AuthService } from './auth.service'
import { AcademicService } from './academic.service'
import { AcademicRepository } from '../repositories/academic.repository'
import { TimetableRepository } from '../repositories/timetable.repository'
import { AuditRepository } from '../repositories/audit.repository'
import { academicIdSchema } from '../../shared/schemas/academic'
import {
  timetableListSchema,
  timetableSaveSchema,
  timetableDataSchema,
  type TimetableListInput,
  type TimetableSaveInput,
} from '../../shared/schemas/timetable'
import { AppError } from '../utils/errors'
import { owned, assertRule } from './academic-rules'
import { assertTimetableAvailable } from './timetable-rules'
export class TimetableService {
  constructor(
    private readonly db: SchoolDatabase,
    private readonly auth: AuthService,
  ) {}
  list(senderId: number, raw: TimetableListInput) {
    const scope = new AcademicService(this.db, this.auth).readScope(senderId, 'course')
    return new TimetableRepository(this.db).list(
      scope.schoolId,
      timetableListSchema.parse(raw),
      scope.employeeId,
    )
  }
  get(senderId: number, id: string) {
    academicIdSchema.parse({ id })
    const scope = new AcademicService(this.db, this.auth).readScope(senderId, 'course')
    const row = new TimetableRepository(this.db).list(
      scope.schoolId,
      { page: 1, pageSize: 1, search: '' },
      scope.employeeId,
      id,
    ).items[0]
    if (!row) throw new AppError('NOT_FOUND', 'ไม่พบตารางเรียนที่คุณมีสิทธิ์เข้าถึง')
    return row
  }
  save(senderId: number, raw: TimetableSaveInput) {
    const { user } = this.auth.authorize(senderId, 'academic.manage')
    const input = timetableSaveSchema.parse(raw)
    return this.db.transaction(
      (db) => {
        const repo = new TimetableRepository(db),
          academic = new AcademicRepository(db)
        const previous = input.id
          ? repo.list(user.schoolId, { page: 1, pageSize: 1, search: '' }, undefined, input.id)
              .items[0]
          : undefined
        if (input.id && !previous) throw new AppError('NOT_FOUND', 'ไม่พบตารางเรียนในโรงเรียนนี้')
        if (previous) {
          assertRule(
            previous.updatedAt === input.expectedUpdatedAt,
            'ข้อมูลถูกเปลี่ยนแล้ว กรุณาโหลดใหม่',
          )
          assertRule(previous.courseId === input.courseId, 'ไม่สามารถย้ายตารางเรียนไปอีกรายวิชา')
          if (new AttendanceRepository(db).hasSlotSessions(previous.id))
            assertRule(
              previous.weekday === input.weekday &&
                previous.startTime === input.startTime &&
                previous.endTime === input.endTime,
              'มีประวัติเช็กชื่อแล้ว ให้ปิดตารางเดิมและสร้างตารางใหม่แทน',
            )
        }
        const data = timetableDataSchema.parse({
          courseId: input.courseId,
          weekday: input.weekday,
          startTime: input.startTime,
          endTime: input.endTime,
          active: input.active,
        })
        const offering = owned(academic.course(data.courseId), user.schoolId, data.active)
        const term = academic.term(offering.semesterId)
        assertRule(!!term, 'ไม่พบภาคเรียน')
        if (data.active) {
          owned(academic.year(term.academicYearId), user.schoolId, true)
          assertRule(term.active, 'ภาคเรียนถูกปิดใช้งานแล้ว')
          owned(academic.room(offering.classroomId), user.schoolId, true)
          const teachers = academic.teachers(offering.id)
          assertRule(teachers.length > 0, 'รายวิชาต้องมีผู้สอนก่อนจัดตารางเรียน')
          for (const teacher of teachers) {
            const person = owned(academic.employee(teacher.teacherId), user.schoolId, true)
            assertRule(
              person.status === 'active' && academic.employeeRoles(person.id).includes('teacher'),
              'ผู้สอนต้องเป็นครูที่ปฏิบัติงานอยู่',
            )
          }
          assertTimetableAvailable(
            db,
            data,
            user.schoolId,
            offering.classroomId,
            teachers.map((t) => t.teacherId),
            term.startDate,
            term.endDate,
            input.id,
          )
        }
        const id = input.id ?? randomUUID(),
          now = new Date(
            Math.max(Date.now(), previous ? Date.parse(previous.updatedAt) + 1 : 0),
          ).toISOString()
        repo.save(id, data, now, !!previous)
        new AuditRepository(db).append(
          user.id,
          `timetable.${previous ? 'update' : 'create'}`,
          'timetable',
          id,
          previous
            ? {
                courseId: previous.courseId,
                weekday: previous.weekday,
                startTime: previous.startTime,
                endTime: previous.endTime,
                active: previous.active,
              }
            : null,
          data,
        )
        return repo.list(user.schoolId, { page: 1, pageSize: 1, search: '' }, undefined, id)
          .items[0]!
      },
      { behavior: 'immediate' },
    )
  }
}
