import type { TimetableData } from '../../shared/schemas/timetable'
import type { SchoolDatabase } from '../database/database'
import { TimetableRepository } from '../repositories/timetable.repository'
import { assertRule } from './academic-rules'
export function occursOnWeekday(start: string, end: string, weekday: number) {
  const first = Date.parse(`${start}T00:00:00Z`)
  return (
    first + ((weekday - new Date(first).getUTCDay() + 7) % 7) * 86400000 <=
    Date.parse(`${end}T00:00:00Z`)
  )
}
export function assertTimetableAvailable(
  db: SchoolDatabase,
  input: TimetableData,
  schoolId: string,
  roomId: string,
  teacherIds: string[],
  startDate: string,
  endDate: string,
  excludeId?: string,
) {
  assertRule(occursOnWeekday(startDate, endDate, input.weekday), 'ไม่มีวันเรียนนี้ในช่วงภาคเรียน')
  const conflicts = new TimetableRepository(db).conflicts(
    input,
    schoolId,
    roomId,
    teacherIds,
    startDate,
    endDate,
    excludeId,
  )
  assertRule(
    !conflicts.some((row) =>
      occursOnWeekday(
        row.startDate > startDate ? row.startDate : startDate,
        row.endDate < endDate ? row.endDate : endDate,
        input.weekday,
      ),
    ),
    'เวลาเรียนทับซ้อนกับห้องเรียนหรือผู้สอน (รวมครูผู้ช่วย)',
  )
}
