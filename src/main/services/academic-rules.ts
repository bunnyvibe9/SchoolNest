import { AttendanceRepository } from '../repositories/attendance.repository'
import { ScoresRepository } from '../repositories/scores.repository'
import { TimetableRepository } from '../repositories/timetable.repository'
import { AppError } from '../utils/errors'
import { EnrollmentRepository } from '../repositories/enrollment.repository'
import { nextDate, peakOccupancy, schoolDate } from './enrollment-rules'
import { AcademicRepository } from '../repositories/academic.repository'
import type { SchoolDatabase } from '../database/database'
import type { SaveAcademicInput } from '../../shared/schemas/academic'
export interface AcademicMutation {
  db: SchoolDatabase
  repository: AcademicRepository
  schoolId: string
  id: string
  now: string
  exists: boolean
}
export function owned<T extends { schoolId: string; active: boolean }>(
  row: T | undefined,
  schoolId: string,
  requireActive = false,
): T {
  if (!row || row.schoolId !== schoolId) throw new AppError('NOT_FOUND', 'ไม่พบรายการในโรงเรียนนี้')
  if (requireActive && !row.active)
    throw new AppError('CONFLICT', 'รายการที่อ้างอิงถูกปิดใช้งานแล้ว')
  return row
}
export function assertRule(condition: boolean, message: string): asserts condition {
  if (!condition) throw new AppError('CONFLICT', message)
}
export function saveCalendar(
  input: Extract<SaveAcademicInput, { kind: 'year' | 'semester' }>,
  context: AcademicMutation,
) {
  const { repository: r, id, schoolId, now, exists } = context
  const data = input.data
  assertRule(data.startDate <= data.endDate, 'วันสิ้นสุดต้องไม่ก่อนวันเริ่มต้น')
  assertRule(!data.isCurrent || data.active, 'ปีหรือภาคเรียนปัจจุบันต้องเปิดใช้งาน')
  if (input.kind === 'year') {
    const children = exists ? r.terms(id) : []
    const enrollmentRows = new EnrollmentRepository(context.db).yearHistory(id)
    assertRule(
      enrollmentRows.every(
        (row) =>
          row.startDate >= data.startDate &&
          (row.endDate
            ? row.endDate <= nextDate(data.endDate)
            : data.endDate >= (r.year(id)?.endDate ?? data.endDate)),
      ),
      'ช่วงปีต้องครอบคลุมประวัติการลงทะเบียนเดิม',
    )
    assertRule(
      children.every((term) => term.startDate >= data.startDate && term.endDate <= data.endDate),
      'ช่วงปีการศึกษาต้องครอบคลุมภาคเรียนเดิมทั้งหมด',
    )
    if (exists && r.year(id)?.isCurrent)
      assertRule(data.isCurrent, 'เลือกปีอื่นเป็นปีปัจจุบันก่อนปิดปีนี้')
    if (!data.active)
      assertRule(
        !children.some((term) => term.active) && !r.roomsForYear(id).some((room) => room.active),
        'ยังมีภาคเรียนหรือห้องเรียนที่เปิดใช้งานในปีนี้',
      )
    r.saveYear(id, schoolId, input.data, now, exists)
  } else {
    const term = input.data
    const year = owned(r.year(term.academicYearId), schoolId, term.active)
    assertRule(
      term.startDate >= year.startDate && term.endDate <= year.endDate,
      'ภาคเรียนต้องอยู่ภายในปีการศึกษา',
    )
    if (exists)
      assertRule(
        r.term(id)?.academicYearId === term.academicYearId,
        'ไม่สามารถย้ายภาคเรียนไปปีการศึกษาอื่น',
      )
    if (
      exists &&
      (new TimetableRepository(context.db).forSemester(id).length ||
        new ScoresRepository(context.db).hasSemesterSheets(id) ||
        new AttendanceRepository(context.db).hasContextSessions(id, 'semester'))
    ) {
      const previous = r.term(id)!
      assertRule(
        previous.startDate === term.startDate && previous.endDate === term.endDate,
        'ไม่สามารถเปลี่ยนช่วงภาคเรียนที่มีตารางเรียน ใบคะแนน หรือประวัติเช็กชื่อแล้ว',
      )
    }
    const siblings = r.terms(term.academicYearId).filter((row) => row.id !== id)
    if (term.active)
      assertRule(
        !siblings.some(
          (row) => row.active && row.startDate <= term.endDate && row.endDate >= term.startDate,
        ),
        'ช่วงวันที่ทับซ้อนกับภาคเรียนอื่น',
      )
    if (exists && r.term(id)?.isCurrent && year.isCurrent)
      assertRule(term.isCurrent, 'เลือกภาคเรียนอื่นเป็นภาคเรียนปัจจุบันก่อนปิดภาคเรียนนี้')
    if (!term.active)
      assertRule(!r.activeCoursesFor('semester', id), 'ยังมีรายวิชาที่เปิดสอนในภาคเรียนนี้')
    r.saveTerm(id, term, now, exists)
  }
  r.syncCurrentSettings(schoolId, now)
}
export function saveCatalog(
  input: Extract<SaveAcademicInput, { kind: 'level' | 'subject' | 'classroom' }>,
  context: AcademicMutation,
) {
  const { repository: r, id, schoolId, now, exists } = context
  if (input.kind === 'level') {
    if (!input.data.active) assertRule(!r.levelUsed(id), 'ยังมีห้องเรียนที่ใช้ระดับชั้นนี้')
    r.saveLevel(id, schoolId, input.data, now, exists)
  } else if (input.kind === 'subject') {
    if (!input.data.active)
      assertRule(!r.activeCoursesFor('subject', id), 'ยังมีรายวิชาที่เปิดสอนโดยใช้วิชานี้')
    r.saveSubject(id, schoolId, input.data, now, exists)
  } else {
    const room = input.data
    const year = owned(r.year(room.academicYearId), schoolId, room.active)
    const intervals = new EnrollmentRepository(context.db)
      .intervals(id)
      .map((row) => ({ startDate: row.startDate, endDate: row.endDate ?? nextDate(row.yearEnd) }))
    assertRule(
      peakOccupancy(intervals, schoolDate(), nextDate(year.endDate)) <= room.capacity,
      'ความจุน้อยกว่าจำนวนนักเรียนที่ลงทะเบียน',
    )
    if (!room.active)
      assertRule(
        !intervals.some((row) => row.endDate > schoolDate()),
        'ยังมีนักเรียนในห้องเรียนนี้',
      )
    if (exists && intervals.length)
      assertRule(
        r.room(id)?.gradeLevelId === room.gradeLevelId,
        'ไม่สามารถเปลี่ยนระดับชั้นของห้องที่มีประวัตินักเรียน',
      )
    owned(r.level(room.gradeLevelId), schoolId, room.active)
    if (room.homeroomTeacherId) {
      const teacher = owned(r.employee(room.homeroomTeacherId), schoolId, room.active)
      if (room.active)
        assertRule(
          teacher.status === 'active' && r.employeeRoles(teacher.id).includes('teacher'),
          'ครูประจำชั้นต้องเป็นบุคลากรที่มีบทบาทครูและปฏิบัติงานอยู่',
        )
    }
    if (exists)
      assertRule(
        r.room(id)?.academicYearId === room.academicYearId,
        'ไม่สามารถย้ายห้องเรียนไปปีการศึกษาอื่น',
      )
    if (!room.active)
      assertRule(!r.activeCoursesFor('classroom', id), 'ยังมีรายวิชาที่เปิดสอนในห้องนี้')
    r.saveRoom(id, schoolId, room, now, exists)
  }
}
