import type { AcademicService } from '../src/main/services/academic.service'
import type { TimetableService } from '../src/main/services/timetable.service'
export function seedTimetable(
  academics: AcademicService,
  timetable: TimetableService,
  senderId: number,
) {
  const courses = academics.list(senderId, 'course', { page: 1, pageSize: 100, search: '' }).items
  for (const [index, course] of courses.entries()) {
    const hour = 9 + Math.floor(index / 3)
    timetable.save(senderId, {
      courseId: course.id,
      weekday: (index % 3) + 1,
      startTime: `${String(hour).padStart(2, '0')}:00`,
      endTime: `${String(hour + 1).padStart(2, '0')}:00`,
      active: true,
    })
  }
}
