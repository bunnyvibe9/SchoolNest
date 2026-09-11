import { sql } from 'drizzle-orm'
import type { SchoolDatabase } from '../database/database'
import type { DashboardSummary } from '../../shared/types/dashboard'
export class DashboardRepository {
  constructor(private readonly db: SchoolDatabase) {}
  students(schoolId: string, date: string) {
    return this.db.get<NonNullable<DashboardSummary['students']>>(sql`
 SELECT count(*) AS active, coalesce(sum(CASE WHEN EXISTS (
 SELECT 1 FROM enrollment e JOIN student_classroom_history h ON h.enrollment_id=e.id
 JOIN academic_year y ON y.id=e.academic_year_id
 WHERE e.student_id=s.id AND y.school_id=${schoolId} AND y.is_current=1 AND y.start_date<=${date} AND y.end_date>=${date}
 AND h.cancelled_at IS NULL AND h.start_date<=${date} AND (h.end_date IS NULL OR h.end_date>${date})
 ) THEN 1 ELSE 0 END),0) AS enrolled FROM student s WHERE s.school_id=${schoolId} AND s.active=1
 `)!
  }
  attendance(schoolId: string, date: string) {
    return this.db.get<NonNullable<DashboardSummary['attendance']>>(sql`
 WITH live AS (SELECT s.id,s.status FROM attendance_session s JOIN course c ON c.id=s.course_id
 WHERE c.school_id=${schoolId} AND s.date=${date} AND s.status!='cancelled')
 SELECT (SELECT count(*) FROM live WHERE status='draft') AS draft,
 (SELECT count(*) FROM live WHERE status='saved') AS saved,
 count(CASE WHEN r.status='present' THEN 1 END) AS present,
 count(CASE WHEN r.status='absent' THEN 1 END) AS absent,
 count(CASE WHEN r.status='late' THEN 1 END) AS late,
 count(CASE WHEN r.status='excused' THEN 1 END) AS excused,
 count(CASE WHEN r.status IS NULL THEN 1 END) AS unmarked
 FROM attendance_record r JOIN live ON live.id=r.session_id
 `)!
  }
  grades(schoolId: string) {
    return this.db.get<NonNullable<DashboardSummary['grades']>>(sql`
 SELECT count(*) AS courses,count(g.id) AS finalized,count(*)-count(g.id) AS pending
 FROM course c JOIN semester s ON s.id=c.semester_id JOIN academic_year y ON y.id=s.academic_year_id
 LEFT JOIN grade_revision g ON g.course_id=c.id AND g.reopened_at IS NULL
 WHERE c.school_id=${schoolId} AND y.school_id=${schoolId} AND c.active=1 AND s.is_current=1 AND y.is_current=1
 `)!
  }
}
