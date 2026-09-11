import { ScoresRepository } from '../repositories/scores.repository'
import { AttendanceRepository } from '../repositories/attendance.repository'
import { randomUUID } from 'node:crypto'
import type { SchoolDatabase } from '../database/database'
import { AuthService } from './auth.service'
import { AcademicRepository } from '../repositories/academic.repository'
import { StudentRepository } from '../repositories/student.repository'
import { EnrollmentRepository } from '../repositories/enrollment.repository'
import { AuditRepository } from '../repositories/audit.repository'
import { owned, assertRule } from './academic-rules'
import { AppError } from '../utils/errors'
import { nextDate, peakOccupancy, schoolDate } from './enrollment-rules'
import {
  enrollmentCancelTransferSchema,
  type EnrollmentCancelTransferInput,
  enrollmentCorrectTransferSchema,
  type EnrollmentCorrectTransferInput,
  enrollmentReopenSchema,
  type EnrollmentReopenInput,
  enrollmentCreateSchema,
  enrollmentTransferSchema,
  enrollmentEndSchema,
  type EnrollmentCreateInput,
  type EnrollmentTransferInput,
  type EnrollmentEndInput,
} from '../../shared/schemas/student'
export class EnrollmentService {
  constructor(
    private readonly db: SchoolDatabase,
    private readonly auth: AuthService,
  ) {}
  private target(
    db: SchoolDatabase,
    schoolId: string,
    yearId: string,
    roomId: string,
    start: string,
    options: {
      allowYearEnd?: boolean
      excludeEnrollmentId?: string
      endExclusive?: string
      historical?: boolean
    } = {},
  ) {
    const academics = new AcademicRepository(db),
      year = owned(academics.year(yearId), schoolId, !options.historical),
      room = owned(academics.room(roomId), schoolId, !options.historical)
    assertRule(room.academicYearId === year.id, 'ห้องเรียนและปีการศึกษาต้องตรงกัน')
    assertRule(
      start >= year.startDate &&
        (start <= year.endDate ||
          (options.allowYearEnd === true && start === nextDate(year.endDate))),
      'วันที่ต้องอยู่ในปีการศึกษา',
    )
    const intervals = new EnrollmentRepository(db)
      .intervals(roomId, options.excludeEnrollmentId)
      .map((row) => ({ startDate: row.startDate, endDate: row.endDate ?? nextDate(row.yearEnd) }))
    assertRule(
      peakOccupancy(intervals, start, options.endExclusive ?? nextDate(year.endDate)) <
        room.capacity,
      'ห้องเรียนเต็มในช่วงวันที่เลือก',
    )
  }
  private unchangedRosters(db: SchoolDatabase, room: string, from: string, until: string) {
    if (from === until) return
    const last = new Date(Date.parse(`${until}T00:00:00Z`) - 86400000).toISOString().slice(0, 10)
    assertRule(
      !new AttendanceRepository(db).hasRoomSessions(room, from, last),
      'มีคาบเช็กชื่อแล้ว กรุณายกเลิกคาบที่ได้รับผลกระทบก่อนแก้ไขประวัติ',
    )
    assertRule(
      !new ScoresRepository(db).hasRoomSheets(room, from, until),
      'มีใบคะแนนแล้ว กรุณายกเลิกใบคะแนนที่ได้รับผลกระทบก่อนแก้ไขประวัติ',
    )
  }
  cancelTransfer(senderId: number, raw: EnrollmentCancelTransferInput) {
    const input = enrollmentCancelTransferSchema.parse(raw)
    return this.change(
      senderId,
      input.id,
      input.expectedUpdatedAt,
      (db, r, record, history, now, schoolId) => {
        const rows = new StudentRepository(db).history(record.id),
          index = rows.findIndex((row) => row.id === history.id),
          previous = rows[index - 1],
          next = rows[index + 1]
        assertRule(
          !!previous &&
            previous.endDate === history.startDate &&
            (!next || history.endDate === next.startDate),
          'ยกเลิกได้เฉพาะการย้ายห้องที่มีประวัติก่อนหน้าและช่วงวันที่ต่อเนื่องกัน',
        )
        const year = owned(new AcademicRepository(db).year(record.academicYearId), schoolId),
          until = history.endDate ?? nextDate(year.endDate)
        if (previous.classroomId !== history.classroomId) {
          this.target(
            db,
            schoolId,
            record.academicYearId,
            previous.classroomId,
            history.startDate,
            {
              excludeEnrollmentId: record.id,
              endExclusive: until,
              historical: until <= schoolDate(),
            },
          )
          for (const room of [previous.classroomId, history.classroomId])
            this.unchangedRosters(db, room, history.startDate, until)
        }
        r.cancelTransfer(history.id, input.reason, now)
        r.closeHistory(previous.id, history.endDate, now)
        r.update(record.id, now)
        return {
          action: 'enrollment.cancel-transfer',
          before: { previous, transfer: history },
          after: {
            previous: { ...previous, endDate: history.endDate, updatedAt: now },
            transfer: {
              ...history,
              cancelledAt: now,
              cancellationReason: input.reason,
              updatedAt: now,
            },
          },
        }
      },
      input.historyId,
    )
  }
  create(senderId: number, raw: EnrollmentCreateInput) {
    const input = enrollmentCreateSchema.parse(raw),
      { user } = this.auth.authorize(senderId, 'student.update')
    return this.db.transaction(
      (db) => {
        const student = new StudentRepository(db).find(input.studentId, user.schoolId, schoolDate())
        if (!student) throw new AppError('NOT_FOUND', 'ไม่พบนักเรียนในโรงเรียนนี้')
        assertRule(student.active && student.status === 'studying', 'นักเรียนต้องมีสถานะกำลังศึกษา')
        assertRule(
          !student.admissionDate || input.startDate >= student.admissionDate,
          'วันที่ลงทะเบียนต้องไม่ก่อนวันรับเข้า',
        )
        this.target(db, user.schoolId, input.academicYearId, input.classroomId, input.startDate)
        assertRule(
          !new AttendanceRepository(db).hasRoomSessions(input.classroomId, input.startDate),
          'มีคาบเช็กชื่อแล้ว กรุณายกเลิกคาบที่ได้รับผลกระทบก่อนลงทะเบียนย้อนหลัง',
        )
        assertRule(
          !new ScoresRepository(db).hasRoomSheets(input.classroomId, input.startDate),
          'มีใบคะแนนแล้ว กรุณายกเลิกใบคะแนนที่ได้รับผลกระทบก่อนเปลี่ยนประวัติย้อนหลัง',
        )
        const r = new EnrollmentRepository(db)
        assertRule(
          !r.forStudent(input.studentId).some((row) => row.academicYearId === input.academicYearId),
          'มีการลงทะเบียนในปีนี้แล้ว',
        )
        const id = randomUUID(),
          now = new Date().toISOString()
        r.create(id, input.studentId, input.academicYearId, now)
        r.addHistory(randomUUID(), id, input.classroomId, input.startDate, 'ลงทะเบียน', now)
        new AuditRepository(db).append(user.id, 'enrollment.create', 'enrollment', id, null, {
          studentId: input.studentId,
          classroomId: input.classroomId,
          startDate: input.startDate,
        })
        return id
      },
      { behavior: 'immediate' },
    )
  }
  transfer(senderId: number, raw: EnrollmentTransferInput) {
    const input = enrollmentTransferSchema.parse(raw)
    return this.change(
      senderId,
      input.id,
      input.expectedUpdatedAt,
      (db, r, record, history, now, schoolId) => {
        assertRule(input.startDate > history.startDate, 'วันย้ายต้องหลังวันเริ่มต้นรายการล่าสุด')
        assertRule(input.classroomId !== history.classroomId, 'กรุณาเลือกห้องเรียนอื่น')
        this.target(db, schoolId, record.academicYearId, input.classroomId, input.startDate)
        const attendance = new AttendanceRepository(db)
        assertRule(
          !attendance.hasRoomSessions(history.classroomId, input.startDate) &&
            !attendance.hasRoomSessions(input.classroomId, input.startDate),
          'มีคาบเช็กชื่อแล้ว กรุณายกเลิกคาบที่ได้รับผลกระทบก่อนย้ายย้อนหลัง',
        )
        const scores = new ScoresRepository(db)
        assertRule(
          !scores.hasRoomSheets(history.classroomId, input.startDate) &&
            !scores.hasRoomSheets(input.classroomId, input.startDate),
          'มีใบคะแนนแล้ว กรุณายกเลิกใบคะแนนที่ได้รับผลกระทบก่อนเปลี่ยนประวัติย้อนหลัง',
        )
        r.closeHistory(history.id, input.startDate, now)
        r.addHistory(randomUUID(), record.id, input.classroomId, input.startDate, input.reason, now)
        r.update(record.id, now)
        return {
          action: 'enrollment.transfer',
          before: { classroomId: history.classroomId },
          after: { classroomId: input.classroomId, startDate: input.startDate },
        }
      },
    )
  }
  correctTransfer(senderId: number, raw: EnrollmentCorrectTransferInput) {
    const input = enrollmentCorrectTransferSchema.parse(raw)
    return this.change(
      senderId,
      input.id,
      input.expectedUpdatedAt,
      (db, r, record, history, now, schoolId) => {
        const rows = new StudentRepository(db).history(record.id),
          index = rows.findIndex((row) => row.id === history.id),
          previous = rows[index - 1],
          next = rows[index + 1]
        assertRule(
          !!previous &&
            previous.endDate === history.startDate &&
            (!next || history.endDate === next.startDate),
          'ต้องเลือกการย้ายห้องที่มีประวัติก่อนหน้าและช่วงวันที่ต่อเนื่องกัน',
        )
        const year = owned(new AcademicRepository(db).year(record.academicYearId), schoolId),
          endExclusive = history.endDate ?? nextDate(year.endDate),
          historical = endExclusive <= schoolDate()
        assertRule(
          input.startDate < endExclusive,
          'วันย้ายต้องก่อนการย้ายถัดไปหรือวันสิ้นสุดการลงทะเบียน',
        )
        assertRule(
          !next || input.classroomId !== next.classroomId,
          'กรุณาเลือกห้องที่ต่างจากห้องถัดไป',
        )
        assertRule(input.startDate > previous.startDate, 'วันย้ายต้องหลังวันเริ่มต้นห้องก่อนหน้า')
        assertRule(
          input.classroomId !== previous.classroomId,
          'กรุณาเลือกห้องที่ต่างจากห้องก่อนหน้า',
        )
        assertRule(
          input.startDate !== history.startDate || input.classroomId !== history.classroomId,
          'วันที่และห้องเรียนยังไม่เปลี่ยน',
        )
        this.target(db, schoolId, record.academicYearId, input.classroomId, input.startDate, {
          excludeEnrollmentId: record.id,
          endExclusive,
          historical,
        })
        if (input.startDate > history.startDate)
          this.target(
            db,
            schoolId,
            record.academicYearId,
            previous.classroomId,
            history.startDate,
            {
              excludeEnrollmentId: record.id,
              endExclusive: input.startDate,
              historical: input.startDate <= schoolDate(),
            },
          )
        const from = input.startDate < history.startDate ? input.startDate : history.startDate,
          until = input.startDate > history.startDate ? input.startDate : history.startDate
        const ranges = [
          { room: previous.classroomId, from, until },
          ...(input.classroomId === history.classroomId
            ? [{ room: history.classroomId, from, until }]
            : [
                {
                  room: history.classroomId,
                  from: history.startDate,
                  until: endExclusive,
                },
                { room: input.classroomId, from: input.startDate, until: endExclusive },
              ]),
        ]
        for (const range of ranges) this.unchangedRosters(db, range.room, range.from, range.until)
        r.closeHistory(previous.id, input.startDate, now)
        r.correctTransfer(history.id, input.classroomId, input.startDate, input.reason, now)
        r.update(record.id, now)
        return {
          action: 'enrollment.correct-transfer',
          before: { previous, transfer: history },
          after: {
            previous: { ...previous, endDate: input.startDate, updatedAt: now },
            transfer: {
              ...history,
              updatedAt: now,
              classroomId: input.classroomId,
              classroomName: new AcademicRepository(db).room(input.classroomId)!.name,
              startDate: input.startDate,
              reason: input.reason,
            },
          },
        }
      },
      input.historyId,
    )
  }
  end(senderId: number, raw: EnrollmentEndInput) {
    const input = enrollmentEndSchema.parse(raw)
    assertRule(input.endDate <= schoolDate(), 'ไม่สามารถสิ้นสุดการลงทะเบียนล่วงหน้า')
    return this.change(
      senderId,
      input.id,
      input.expectedUpdatedAt,
      (db, r, record, history, now, schoolId) => {
        const year = owned(new AcademicRepository(db).year(record.academicYearId), schoolId)
        assertRule(
          input.endDate > history.startDate && input.endDate <= nextDate(year.endDate),
          'วันสิ้นสุดต้องหลังวันเริ่มต้นล่าสุดและไม่เกินวันถัดจากสิ้นปี',
        )
        assertRule(
          !new AttendanceRepository(db).hasRoomSessions(history.classroomId, input.endDate),
          'มีคาบเช็กชื่อแล้ว กรุณายกเลิกคาบที่ได้รับผลกระทบก่อนสิ้นสุดย้อนหลัง',
        )
        assertRule(
          !new ScoresRepository(db).hasRoomSheets(history.classroomId, input.endDate),
          'มีใบคะแนนแล้ว กรุณายกเลิกใบคะแนนที่ได้รับผลกระทบก่อนเปลี่ยนประวัติย้อนหลัง',
        )
        r.closeHistory(history.id, input.endDate, now)
        r.update(record.id, now, {
          status: input.status,
          endDate: input.endDate,
          reason: input.reason,
        })
        return {
          action: 'enrollment.end',
          before: { status: record.status },
          after: { status: input.status, endDate: input.endDate },
        }
      },
    )
  }
  reopen(senderId: number, raw: EnrollmentReopenInput) {
    const input = enrollmentReopenSchema.parse(raw),
      { user } = this.auth.authorize(senderId, 'student.update')
    return this.db.transaction(
      (db) => {
        const r = new EnrollmentRepository(db),
          students = new StudentRepository(db),
          record = r.find(input.id),
          student = record
            ? students.find(record.studentId, user.schoolId, schoolDate())
            : undefined
        if (!record || !student) throw new AppError('NOT_FOUND', 'ไม่พบการลงทะเบียนในโรงเรียนนี้')
        assertRule(
          record.updatedAt === input.expectedUpdatedAt,
          'ข้อมูลถูกเปลี่ยนแล้ว กรุณาโหลดใหม่',
        )
        assertRule(record.status !== 'active' && !!record.endDate, 'การลงทะเบียนยังไม่สิ้นสุด')
        assertRule(student.active && student.status === 'studying', 'นักเรียนต้องมีสถานะกำลังศึกษา')
        const history = students.history(record.id).at(-1)
        assertRule(
          !!history && history.endDate === record.endDate,
          'ประวัติห้องเรียนไม่ตรงกับการสิ้นสุด',
        )
        this.target(db, user.schoolId, record.academicYearId, history.classroomId, record.endDate, {
          allowYearEnd: true,
        })
        assertRule(
          !new AttendanceRepository(db).hasRoomSessions(history.classroomId, record.endDate),
          'มีคาบเช็กชื่อแล้ว กรุณายกเลิกคาบที่ได้รับผลกระทบก่อนเปิดการลงทะเบียนย้อนหลัง',
        )
        assertRule(
          !new ScoresRepository(db).hasRoomSheets(history.classroomId, record.endDate),
          'มีใบคะแนนแล้ว กรุณายกเลิกใบคะแนนที่ได้รับผลกระทบก่อนเปิดการลงทะเบียนย้อนหลัง',
        )
        const now = new Date(Math.max(Date.now(), Date.parse(record.updatedAt) + 1)).toISOString()
        r.reopen(record.id, history.id, input.reason, now)
        new AuditRepository(db).append(
          user.id,
          'enrollment.reopen',
          'enrollment',
          record.id,
          {
            status: record.status,
            endDate: record.endDate,
            reason: record.reason,
            historyId: history.id,
            historyEndDate: history.endDate,
          },
          {
            status: 'active',
            endDate: null,
            reason: input.reason,
            historyId: history.id,
            historyEndDate: null,
          },
        )
        return null
      },
      { behavior: 'immediate' },
    )
  }
  private change(
    senderId: number,
    id: string,
    version: string,
    operation: (
      db: SchoolDatabase,
      r: EnrollmentRepository,
      record: NonNullable<ReturnType<EnrollmentRepository['find']>>,
      history: ReturnType<StudentRepository['history']>[number],
      now: string,
      schoolId: string,
    ) => { action: string; before: Record<string, unknown>; after: Record<string, unknown> },
    historyId?: string,
  ) {
    const { user } = this.auth.authorize(senderId, 'student.update')
    return this.db.transaction(
      (db) => {
        const r = new EnrollmentRepository(db),
          record = r.find(id),
          students = new StudentRepository(db)
        if (!record || !students.find(record.studentId, user.schoolId, schoolDate()))
          throw new AppError('NOT_FOUND', 'ไม่พบการลงทะเบียนในโรงเรียนนี้')
        assertRule(record.updatedAt === version, 'ข้อมูลถูกเปลี่ยนแล้ว กรุณาโหลดใหม่')
        const rows = students.history(id),
          last = rows.at(-1)
        assertRule(
          !!last && last.endDate === record.endDate,
          'ประวัติห้องเรียนไม่ตรงกับสถานะการลงทะเบียน',
        )
        if (!historyId) assertRule(record.status === 'active', 'การลงทะเบียนสิ้นสุดแล้ว')
        const history = historyId ? rows.find((row) => row.id === historyId) : last
        assertRule(!!history, 'ไม่พบประวัติห้องเรียนในการลงทะเบียนนี้')
        const now = new Date(Math.max(Date.now(), Date.parse(record.updatedAt) + 1)).toISOString()
        const audit = operation(db, r, record, history, now, user.schoolId)
        new AuditRepository(db).append(
          user.id,
          audit.action,
          'enrollment',
          id,
          audit.before,
          audit.after,
        )
        return null
      },
      { behavior: 'immediate' },
    )
  }
}
