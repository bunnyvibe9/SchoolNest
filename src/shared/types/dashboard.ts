import type { FinanceReport } from '../schemas/billing'
export interface DashboardSummary {
  date: string
  generatedAt: string
  students?: { active: number; enrolled: number }
  attendance?: {
    draft: number
    saved: number
    present: number
    absent: number
    late: number
    excused: number
    unmarked: number
  }
  grades?: { courses: number; finalized: number; pending: number }
  finance?: FinanceReport
}
