import { AttendanceRepository } from '../repositories/attendance.repository'
import { ScoresRepository } from '../repositories/scores.repository'
import { AssessmentRepository } from '../repositories/assessment.repository'
import type { SaveAcademicInput } from '../../shared/schemas/academic'
import { TimetableRepository } from '../repositories/timetable.repository'
import { assertTimetableAvailable } from './timetable-rules'
import { TeachingRepository } from '../repositories/teaching.repository'
import { ProfileRepository } from '../repositories/profile.repository'
import { assertRule, owned, type AcademicMutation } from './academic-rules'
export function saveTeaching(
  input: Extract<SaveAcademicInput, { kind: 'employee' | 'course' }>,
  context: AcademicMutation,
) {
  const { repository: r, db, id, schoolId, now, exists } = context
  const writer = new TeachingRepository(db)
  if (input.kind === 'employee') {
    const data = input.data
    assertRule(
      !data.teachingRoles.includes('homeroom_teacher') || data.teachingRoles.includes('teacher'),
      'บทบาทครูประจำชั้นต้องมีบทบาทครูด้วย',
    )
    if (!data.active || data.status !== 'active' || !data.teachingRoles.includes('teacher'))
      assertRule(
        !r.activeTeacherUse(id),
        'บุคลากรนี้ยังเป็นครูประจำชั้นหรือมีรายวิชาที่เปิดสอนอยู่',
      )
    const profiles = new ProfileRepository(db)
    if (!data.active || data.status !== 'active')
      assertRule(!profiles.activeAccounts(id).length, 'กรุณาปิดบัญชีที่ผูกกับบุคลากรนี้ก่อน')
    const profileRoles = profiles.activeAccountRoles(id)
    for (const teachingRole of ['teacher', 'homeroom_teacher'] as const)
      if (!data.teachingRoles.includes(teachingRole))
        assertRule(!profileRoles.includes(teachingRole), 'ยังมีบัญชีที่ต้องใช้บทบาทการสอนนี้')
    writer.saveEmployee(id, schoolId, data, now, exists)
  } else {
    const data = input.data
    const term = r.term(data.semesterId)
    assertRule(!!term, 'ไม่พบภาคเรียน')
    owned(r.year(term.academicYearId), schoolId, data.active)
    const room = owned(r.room(data.classroomId), schoolId, data.active)
    owned(r.subject(data.subjectId), schoolId, data.active)
    owned(r.scheme(data.gradingSchemeId), schoolId, data.active)
    assertRule(
      room.academicYearId === term.academicYearId,
      'ห้องเรียนและภาคเรียนต้องอยู่ปีการศึกษาเดียวกัน',
    )
    if (data.active) assertRule(term.active, 'ภาคเรียนถูกปิดใช้งานแล้ว')
    for (const assignment of data.teachers) {
      const teacher = owned(r.employee(assignment.teacherId), schoolId, data.active)
      if (data.active)
        assertRule(
          teacher.status === 'active' && r.employeeRoles(teacher.id).includes('teacher'),
          'ผู้สอนต้องเป็นบุคลากรที่มีบทบาทครูและปฏิบัติงานอยู่',
        )
    }
    const slots = new TimetableRepository(db).forCourse(id)
    const assessments = new AssessmentRepository(db)
    if (new ScoresRepository(db).current(id)) {
      const previous = r.course(id)!
      assertRule(
        previous.maxScore === data.maxScore && previous.gradingSchemeId === data.gradingSchemeId,
        'ต้องเปิดแก้ไขผลการเรียนก่อนเปลี่ยนเกณฑ์หรือคะแนนเต็มรายวิชา',
      )
    }
    if (!data.active)
      assertRule(
        !assessments.activeWeights(id).length || !!new ScoresRepository(db).current(id),
        'กรุณาปิดรายการประเมินของรายวิชานี้ก่อน',
      )
    if (
      slots.length ||
      assessments.hasCourse(id) ||
      new AttendanceRepository(db).hasContextSessions(id, 'course')
    ) {
      const previous = r.course(id)!
      assertRule(
        previous.semesterId === data.semesterId &&
          previous.classroomId === data.classroomId &&
          previous.subjectId === data.subjectId,
        'ไม่สามารถเปลี่ยนภาคเรียน ห้อง หรือวิชาของรายวิชาที่มีตารางเรียน รายการประเมิน หรือประวัติเช็กชื่อ',
      )
      if (!data.active)
        assertRule(!slots.some((slot) => slot.active), 'กรุณาปิดตารางเรียนของรายวิชานี้ก่อน')
      for (const slot of slots.filter((slot) => slot.active))
        assertTimetableAvailable(
          db,
          slot,
          schoolId,
          data.classroomId,
          data.teachers.map((t) => t.teacherId),
          term.startDate,
          term.endDate,
          slot.id,
        )
    }
    writer.saveCourse(id, schoolId, data, now, exists)
  }
}
