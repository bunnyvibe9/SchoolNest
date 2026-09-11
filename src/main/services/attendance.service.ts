import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { SchoolDatabase } from '../database/database'
import type { AuthService } from './auth.service'
import { AttendanceRepository } from '../repositories/attendance.repository'
import { AcademicRepository } from '../repositories/academic.repository'
import { ProfileRepository } from '../repositories/profile.repository'
import { TimetableRepository } from '../repositories/timetable.repository'
import { AuditRepository } from '../repositories/audit.repository'
import { AppError } from '../utils/errors'
import { assertRule, owned } from './academic-rules'
import { schoolDate } from './enrollment-rules'
import { occursOnWeekday } from './timetable-rules'
import {
  studentAttendanceSchema,
  type StudentAttendanceInput,
  attendanceListSchema,
  attendanceCreateSchema,
  attendanceSaveSchema,
  attendanceTransitionSchema,
  type AttendanceListInput,
  type AttendanceCreateInput,
  type AttendanceSaveInput,
  type AttendanceTransitionInput,
} from '../../shared/schemas/attendance'
export class AttendanceService {
  constructor(
    private readonly db: SchoolDatabase,
    private readonly auth: AuthService,
  ) {}
  private scope(senderId: number, permission: 'attendance.read' | 'attendance.manage') {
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
  private record(r: AttendanceRepository, schoolId: string, id: string, employeeId?: string) {
    const row = r.list(schoolId, { page: 1, pageSize: 1, search: '' }, employeeId, id).items[0]
    if (!row) throw new AppError('NOT_FOUND', 'ไม่พบคาบเรียนที่คุณมีสิทธิ์เข้าถึง')
    return row
  }
  list(senderId: number, raw: AttendanceListInput) {
    const { user, employeeId } = this.scope(senderId, 'attendance.read')
    return new AttendanceRepository(this.db).list(
      user.schoolId,
      attendanceListSchema.parse(raw),
      employeeId,
    )
  }
  history(senderId: number, raw: StudentAttendanceInput) {
    const { user, employeeId } = this.scope(senderId, 'attendance.read')
    return new AttendanceRepository(this.db).history(
      user.schoolId,
      studentAttendanceSchema.parse(raw),
      employeeId,
    )
  }
  slots(senderId: number, raw: AttendanceListInput) {
    const { user, employeeId } = this.scope(senderId, 'attendance.manage')
    return new AttendanceRepository(this.db).slots(
      user.schoolId,
      attendanceListSchema.parse(raw),
      employeeId,
    )
  }
  courses(senderId: number, raw: AttendanceListInput) {
    const { user, employeeId } = this.scope(senderId, 'attendance.manage')
    return new AttendanceRepository(this.db).courses(
      user.schoolId,
      attendanceListSchema.parse(raw),
      employeeId,
    )
  }
  get(senderId: number, id: string) {
    z.uuid().parse(id)
    const { user, employeeId } = this.scope(senderId, 'attendance.read'),
      r = new AttendanceRepository(this.db)
    return { ...this.record(r, user.schoolId, id, employeeId), entries: r.entries(id) }
  }
  create(senderId: number, raw: AttendanceCreateInput) {
    const input = attendanceCreateSchema.parse(raw),
      { user, employeeId } = this.scope(senderId, 'attendance.manage')
    return this.db.transaction(
      (db) => {
        const r = new AttendanceRepository(db),
          a = new AcademicRepository(db),
          slot =
            'timetableId' in input
              ? new TimetableRepository(db).list(
                  user.schoolId,
                  { page: 1, pageSize: 1, search: '' },
                  undefined,
                  input.timetableId,
                ).items[0]
              : undefined
        if ('timetableId' in input && !slot)
          throw new AppError('NOT_FOUND', 'ไม่พบตารางเรียนที่คุณมีสิทธิ์เข้าถึง')
        const courseId = 'courseId' in input ? input.courseId : slot!.courseId
        if (!r.accessibleCourse(user.schoolId, courseId, employeeId))
          throw new AppError(
            'NOT_FOUND',
            slot ? 'ไม่พบตารางเรียนที่คุณมีสิทธิ์เข้าถึง' : 'ไม่พบรายวิชาที่คุณมีสิทธิ์เข้าถึง',
          )
        if (slot) assertRule(slot.active, 'ตารางเรียนถูกปิดใช้งานแล้ว')
        const exception = slot
          ? new TimetableRepository(db).exception(slot.id, input.date)
          : undefined
        assertRule(exception?.mode !== 'cancel', 'งดเรียนตามข้อยกเว้นของวันนี้')
        const creationNote =
          'creationNote' in input
            ? input.creationNote
            : exception?.mode === 'override'
              ? exception.reason
              : ''
        const offering = owned(a.course(courseId), user.schoolId, true),
          term = a.term(offering.semesterId)!,
          year = owned(a.year(term.academicYearId), user.schoolId, true),
          room = owned(a.room(offering.classroomId), user.schoolId, true),
          subject = a.subject(offering.subjectId)!,
          startTime =
            'startTime' in input ? input.startTime : (exception?.startTime ?? slot!.startTime),
          endTime = 'endTime' in input ? input.endTime : (exception?.endTime ?? slot!.endTime)
        assertRule(term.active, 'ภาคเรียนถูกปิดใช้งานแล้ว')
        assertRule(input.date <= schoolDate(), 'ไม่สามารถสร้างคาบเช็กชื่อล่วงหน้า')
        assertRule(
          input.date >= term.startDate &&
            input.date <= term.endDate &&
            (!slot || occursOnWeekday(input.date, input.date, slot.weekday)),
          slot ? 'วันที่ต้องตรงกับวันเรียนและอยู่ในภาคเรียน' : 'วันที่ต้องอยู่ในภาคเรียน',
        )
        assertRule(
          !r.hasRoomSessions(offering.classroomId, input.date, input.date, startTime, endTime),
          'มีคาบเช็กชื่อของห้องเรียนในช่วงเวลานี้แล้ว',
        )
        const roster = r.roster(
          user.schoolId,
          offering.classroomId,
          term.academicYearId,
          input.date,
        )
        assertRule(
          roster.length > 0 && roster.length <= 1000,
          'ต้องมีนักเรียนในห้อง ณ วันที่เลือก (ไม่เกิน 1,000 คน)',
        )
        const id = randomUUID(),
          now = new Date().toISOString()
        r.create(
          {
            id,
            timetableId: slot?.id ?? null,
            creationNote,
            courseId,
            date: input.date,
            startTime,
            endTime,
            label: [
              offering.code,
              subject.nameTh,
              room.name,
              year.name,
              term.name,
              ...(!slot ? ['นอกตาราง'] : []),
            ].join(' · '),
            createdAt: now,
            updatedAt: now,
          },
          roster,
        )
        new AuditRepository(db).append(
          user.id,
          'attendance.create',
          'attendance_session',
          id,
          null,
          {
            timetableId: slot?.id ?? null,
            courseId,
            startTime,
            endTime,
            creationNote,
            date: input.date,
            studentIds: roster.map((row) => row.studentId),
          },
        )
        return { ...this.record(r, user.schoolId, id, employeeId), entries: r.entries(id) }
      },
      { behavior: 'immediate' },
    )
  }
  save(senderId: number, raw: AttendanceSaveInput) {
    const input = attendanceSaveSchema.parse(raw),
      { user, employeeId } = this.scope(senderId, 'attendance.manage')
    return this.db.transaction(
      (db) => {
        const r = new AttendanceRepository(db),
          previous = this.record(r, user.schoolId, input.id, employeeId),
          entries = r.entries(input.id)
        assertRule(
          previous.updatedAt === input.expectedUpdatedAt,
          'ข้อมูลถูกเปลี่ยนแล้ว กรุณาโหลดใหม่',
        )
        assertRule(previous.status === 'draft', 'ต้องเปิดแก้ไขคาบเรียนก่อนบันทึก')
        const ids = new Set(entries.map((row) => row.studentId))
        assertRule(
          input.entries.length === entries.length &&
            input.entries.every((row) => ids.has(row.studentId)),
          'รายชื่อต้องตรงกับภาพบันทึกเดิมทุกคน',
        )
        if (input.complete)
          assertRule(
            input.entries.every((row) => row.status !== null),
            'กรุณาระบุสถานะทุกคนก่อนบันทึกสมบูรณ์',
          )
        const now = new Date(
            Math.max(Date.now(), Date.parse(previous.updatedAt) + 1),
          ).toISOString(),
          status = input.complete ? 'saved' : 'draft'
        r.saveEntries(input.id, input.entries)
        r.update(input.id, status, now)
        new AuditRepository(db).append(
          user.id,
          'attendance.save',
          'attendance_session',
          input.id,
          {
            status: previous.status,
            entries: entries.map(({ studentId, status, note }) => ({ studentId, status, note })),
          },
          { status, entries: input.entries },
        )
        return {
          ...this.record(r, user.schoolId, input.id, employeeId),
          entries: r.entries(input.id),
        }
      },
      { behavior: 'immediate' },
    )
  }
  transition(senderId: number, raw: AttendanceTransitionInput) {
    const input = attendanceTransitionSchema.parse(raw),
      { user, employeeId } = this.scope(senderId, 'attendance.manage')
    return this.db.transaction(
      (db) => {
        const r = new AttendanceRepository(db),
          previous = this.record(r, user.schoolId, input.id, employeeId)
        assertRule(
          previous.updatedAt === input.expectedUpdatedAt,
          'ข้อมูลถูกเปลี่ยนแล้ว กรุณาโหลดใหม่',
        )
        assertRule(
          previous.status !== 'cancelled' &&
            (input.action !== 'reopen' || previous.status === 'saved'),
          'สถานะคาบเรียนไม่อนุญาตให้ทำรายการนี้',
        )
        const status = input.action === 'cancel' ? 'cancelled' : 'draft',
          now = new Date(Math.max(Date.now(), Date.parse(previous.updatedAt) + 1)).toISOString()
        r.update(input.id, status, now, input.reason)
        new AuditRepository(db).append(
          user.id,
          `attendance.${input.action}`,
          'attendance_session',
          input.id,
          { status: previous.status },
          { status, reason: input.reason },
        )
        return {
          ...this.record(r, user.schoolId, input.id, employeeId),
          entries: r.entries(input.id),
        }
      },
      { behavior: 'immediate' },
    )
  }
}
