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
  timetableExceptionListSchema,
  timetableExceptionSaveSchema,
  type TimetableExceptionListInput,
  type TimetableExceptionSaveInput,
  timetableListSchema,
  timetableSaveSchema,
  timetableDataSchema,
  type TimetableListInput,
  type TimetableSaveInput,
} from '../../shared/schemas/timetable'
import { AppError } from '../utils/errors'
import { owned, assertRule } from './academic-rules'
import {
  assertDatedTimetableAvailable,
  occursOnWeekday,
  assertTimetableAvailable,
} from './timetable-rules'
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
  exceptions(senderId: number, raw: TimetableExceptionListInput) {
    const input = timetableExceptionListSchema.parse(raw)
    this.get(senderId, input.timetableId)
    return new TimetableRepository(this.db).exceptions(input)
  }
  saveException(senderId: number, raw: TimetableExceptionSaveInput) {
    const { user } = this.auth.authorize(senderId, 'academic.manage'),
      input = timetableExceptionSaveSchema.parse(raw)
    return this.db.transaction(
      (db) => {
        const r = new TimetableRepository(db),
          a = new AcademicRepository(db),
          slot = r.list(
            user.schoolId,
            { page: 1, pageSize: 1, search: '' },
            undefined,
            input.timetableId,
          ).items[0]
        if (!slot) throw new AppError('NOT_FOUND', 'ไม่พบตารางเรียนในโรงเรียนนี้')
        assertRule(
          slot.updatedAt === input.expectedTimetableUpdatedAt,
          'ตารางเรียนถูกเปลี่ยนแล้ว กรุณาโหลดใหม่',
        )
        const previous = r.exception(slot.id, input.date)
        assertRule(input.mode !== 'restore' || !!previous, 'ยังไม่มีข้อยกเว้นให้คืนตารางเดิม')
        assertRule(
          previous?.updatedAt === input.expectedUpdatedAt,
          'ข้อยกเว้นถูกเปลี่ยนแล้ว กรุณาโหลดใหม่',
        )
        const offering = owned(a.course(slot.courseId), user.schoolId),
          term = a.term(offering.semesterId)!
        assertRule(
          input.date >= term.startDate &&
            input.date <= term.endDate &&
            occursOnWeekday(input.date, input.date, slot.weekday),
          'วันที่ต้องตรงกับวันเรียนและอยู่ในภาคเรียน',
        )
        assertRule(
          !new AttendanceRepository(db).hasSlotSessions(slot.id, input.date, true),
          'กรุณายกเลิกคาบเช็กชื่อของวันนี้ก่อนปรับตาราง',
        )
        if (slot.active && input.mode !== 'cancel') {
          owned(offering, user.schoolId, true)
          owned(a.year(term.academicYearId), user.schoolId, true)
          owned(a.room(offering.classroomId), user.schoolId, true)
          assertRule(term.active, 'ภาคเรียนถูกปิดใช้งานแล้ว')
          const teachers = a.teachers(offering.id)
          assertRule(teachers.length > 0, 'รายวิชาต้องมีผู้สอนก่อนจัดตารางเรียน')
          for (const teacher of teachers) {
            const person = owned(a.employee(teacher.teacherId), user.schoolId, true)
            assertRule(
              person.status === 'active' && a.employeeRoles(person.id).includes('teacher'),
              'ผู้สอนต้องเป็นครูที่ปฏิบัติงานอยู่',
            )
          }
          assertDatedTimetableAvailable(
            db,
            {
              ...slot,
              startTime: input.startTime ?? slot.startTime,
              endTime: input.endTime ?? slot.endTime,
            },
            user.schoolId,
            offering.classroomId,
            teachers.map((t) => t.teacherId),
            input.date,
            slot.id,
          )
        }
        const now = new Date(
            Math.max(Date.now(), previous ? Date.parse(previous.updatedAt) + 1 : 0),
          ).toISOString(),
          data = {
            id: previous?.id ?? randomUUID(),
            timetableId: slot.id,
            date: input.date,
            mode: input.mode,
            startTime: input.startTime,
            endTime: input.endTime,
            reason: input.reason,
            createdAt: previous?.createdAt ?? now,
            updatedAt: now,
          }
        r.saveException(data, !!previous)
        new AuditRepository(db).append(
          user.id,
          'timetable.exception',
          'timetable_exception',
          data.id,
          previous ?? null,
          data,
        )
        return data
      },
      { behavior: 'immediate' },
    )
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
          if (repo.forSlot(previous.id).length)
            assertRule(
              previous.weekday === input.weekday &&
                previous.startTime === input.startTime &&
                previous.endTime === input.endTime,
              'มีข้อยกเว้นรายวันแล้ว ให้ปิดตารางเดิมและสร้างตารางใหม่แทน',
            )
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
