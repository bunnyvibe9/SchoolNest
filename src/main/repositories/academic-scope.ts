import { eq, or, sql } from 'drizzle-orm'
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core'
import type { AcademicKind } from '../../shared/schemas/academic'
import { classroom } from '../database/schema/teaching'

export function assignedAcademicFilter(
  kind: AcademicKind,
  id: AnySQLiteColumn,
  employeeId: string,
) {
  if (kind === 'employee') return eq(id, employeeId)
  const relation = {
    year: sql`sc_term.academic_year_id`,
    semester: sql`sc.semester_id`,
    level: sql`sc_room.grade_level_id`,
    classroom: sql`sc.classroom_id`,
    subject: sql`sc.subject_id`,
    course: sql`sc.id`,
  }[kind]
  const teaches = sql`EXISTS (SELECT 1 FROM course sc JOIN semester sc_term ON sc_term.id = sc.semester_id JOIN classroom sc_room ON sc_room.id = sc.classroom_id JOIN course_teacher sc_teacher ON sc_teacher.course_id = sc.id WHERE sc_teacher.teacher_id = ${employeeId} AND ${relation} = ${id})`
  return kind === 'classroom' ? or(teaches, eq(classroom.homeroomTeacherId, employeeId)) : teaches
}
