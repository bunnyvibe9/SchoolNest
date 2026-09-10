import type { AcademicService } from '../src/main/services/academic.service'
import type { TimetableService } from '../src/main/services/timetable.service'
import type { AttendanceService } from '../src/main/services/attendance.service'
import { schoolDate } from '../src/main/services/enrollment-rules'
export function seedAttendance(
  academics: AcademicService,
  timetables: TimetableService,
  attendance: AttendanceService,
  senderId: number,
) {
  let count = 0
  for (const slot of timetables.list(senderId, { page: 1, pageSize: 100, search: '', active: true })
    .items) {
    const course = academics.get(senderId, 'course', { id: slot.courseId })
    if (course.kind !== 'course') throw Error('course')
    const term = academics.get(senderId, 'semester', { id: course.data.semesterId })
    if (term.kind !== 'semester') throw Error('semester')
    const start = new Date(`${term.data.startDate}T00:00:00Z`)
    start.setUTCDate(start.getUTCDate() + ((slot.weekday - start.getUTCDay() + 7) % 7))
    const date = start.toISOString().slice(0, 10)
    if (date > schoolDate() || date > term.data.endDate) continue
    const session = attendance.create(senderId, { timetableId: slot.id, date }),
      complete = count % 4 !== 0
    attendance.save(senderId, {
      id: session.id,
      expectedUpdatedAt: session.updatedAt,
      complete,
      entries: session.entries.map((entry, index) => ({
        studentId: entry.studentId,
        status:
          !complete && index === session.entries.length - 1
            ? null
            : index === 0
              ? 'late'
              : index === 1
                ? 'absent'
                : 'present',
        note: '',
      })),
    })
    count++
  }
  return count
}
