import type { SchoolDatabase } from '../database/database'
import type { AuthService } from './auth.service'
import type { DashboardSummary } from '../../shared/types/dashboard'
import { DashboardRepository } from '../repositories/dashboard.repository'
import { BillingRepository } from '../repositories/billing.repository'
import { schoolDate } from './enrollment-rules'
export class DashboardService {
  constructor(
    private readonly db: SchoolDatabase,
    private readonly auth: AuthService,
  ) {}
  summary(sender: number): DashboardSummary {
    const { user } = this.auth.authorize(sender, 'dashboard.read'),
      date = schoolDate(),
      generatedAt = new Date().toISOString()
    const students = this.auth.canGrant(sender, 'student.read', 'school'),
      attendance = this.auth.canGrant(sender, 'attendance.read', 'school'),
      grades = this.auth.canGrant(sender, 'grade.read', 'school'),
      finance = this.auth.canGrant(sender, 'billing.read', 'school')
    return this.db.transaction((db) => {
      const r = new DashboardRepository(db)
      return {
        date,
        generatedAt,
        ...(students ? { students: r.students(user.schoolId, date) } : {}),
        ...(attendance ? { attendance: r.attendance(user.schoolId, date) } : {}),
        ...(grades ? { grades: r.grades(user.schoolId) } : {}),
        ...(finance ? { finance: new BillingRepository(db).report(user.schoolId, date) } : {}),
      }
    })
  }
}
