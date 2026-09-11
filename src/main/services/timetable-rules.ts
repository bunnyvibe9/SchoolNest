import type { TimetableData } from '../../shared/schemas/timetable'
import type { SchoolDatabase } from '../database/database'
import { TimetableRepository } from '../repositories/timetable.repository'
import { assertRule } from './academic-rules'
const collision = 'เวลาเรียนทับซ้อนกับห้องเรียนหรือผู้สอน (รวมครูผู้ช่วย)'
export function occursOnWeekday(start: string, end: string, weekday: number) {
  const first = Date.parse(`${start}T00:00:00Z`)
  return (
    first + ((weekday - new Date(first).getUTCDay() + 7) % 7) * 86400000 <=
    Date.parse(`${end}T00:00:00Z`)
  )
}
function hasOccurrence(start: string, end: string, weekday: number, excluded: Set<string>) {
  const first = Date.parse(`${start}T00:00:00Z`),
    last = Date.parse(`${end}T00:00:00Z`)
  // At most one iteration per excluded date, plus the first available occurrence.
  for (
    let day = first + ((weekday - new Date(first).getUTCDay() + 7) % 7) * 86400000;
    day <= last;
    day += 7 * 86400000
  )
    if (!excluded.has(new Date(day).toISOString().slice(0, 10))) return true
  return false
}
export function assertDatedTimetableAvailable(
  db: SchoolDatabase,
  input: TimetableData,
  schoolId: string,
  roomId: string,
  teacherIds: string[],
  date: string,
  excludeId: string,
) {
  const r = new TimetableRepository(db),
    weekday = new Date(`${date}T00:00:00Z`).getUTCDay() || 7,
    data = { ...input, weekday }
  assertRule(
    !r.conflicts(data, schoolId, roomId, teacherIds, date, date, excludeId).some((row) => {
      const exception = r.exception(row.id, date)
      return !exception || exception.mode === 'restore'
    }),
    collision,
  )
  assertRule(
    !r.exceptionConflicts(data, schoolId, roomId, teacherIds, date, date, excludeId).length,
    collision,
  )
  assertRule(
    !r.hasAttendanceConflict(data, schoolId, roomId, teacherIds, date, excludeId),
    'มีคาบเช็กชื่อของห้องเรียนหรือผู้สอนในช่วงเวลานี้แล้ว',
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
  const r = new TimetableRepository(db),
    own = excludeId ? r.forSlot(excludeId) : [],
    excluded = new Set(own.filter((e) => e.mode !== 'restore').map((e) => e.date))
  assertRule(
    !r.conflicts(input, schoolId, roomId, teacherIds, startDate, endDate, excludeId).some((row) =>
      hasOccurrence(
        row.startDate > startDate ? row.startDate : startDate,
        row.endDate < endDate ? row.endDate : endDate,
        input.weekday,
        new Set([
          ...excluded,
          ...r
            .forSlot(row.id)
            .filter((e) => e.mode !== 'restore')
            .map((e) => e.date),
        ]),
      ),
    ),
    collision,
  )
  const actualDate = (row: { date: string }) =>
    occursOnWeekday(row.date, row.date, input.weekday) && !excluded.has(row.date)
  assertRule(
    !r
      .exceptionConflicts(input, schoolId, roomId, teacherIds, startDate, endDate, excludeId)
      .some(actualDate),
    collision,
  )
  for (const exception of own)
    if (exception.mode === 'override')
      assertDatedTimetableAvailable(
        db,
        { ...input, startTime: exception.startTime!, endTime: exception.endTime! },
        schoolId,
        roomId,
        teacherIds,
        exception.date,
        excludeId!,
      )
}
