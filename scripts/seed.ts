import { seedInvoices } from './seed-invoices'
import { BillingService } from '../src/main/services/billing.service'
import { seedScores } from './seed-scores'
import { ScoresService } from '../src/main/services/scores.service'
import { seedAssessments } from './seed-assessments'
import { AssessmentService } from '../src/main/services/assessment.service'
import { seedAttendance } from './seed-attendance'
import { AttendanceService } from '../src/main/services/attendance.service'
import { seedTimetable } from './seed-timetable'
import { TimetableService } from '../src/main/services/timetable.service'
import { resolve } from 'node:path'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { seedPayments } from './seed-payments'
import { PaymentService } from '../src/main/services/payment.service'
import { openDatabase } from '../src/main/database/database'
import { SetupService } from '../src/main/services/setup.service'
import { AuthRepository } from '../src/main/repositories/auth.repository'
import { AuthService } from '../src/main/services/auth.service'
import { AcademicService } from '../src/main/services/academic.service'
import { StudentService } from '../src/main/services/student.service'
import { EnrollmentService } from '../src/main/services/enrollment.service'
import { seedStudents } from './seed-students'
import { seedAcademics } from './seed-academics'
async function main() {
  const filename = resolve('.local/demo/school.db')
  if (existsSync(filename))
    throw new Error('Demo database already exists; existing data was not changed.')
  const database = openDatabase(filename, resolve('src/main/database/migrations'))
  try {
    const password = randomBytes(18).toString('base64url')
    await new SetupService(database.db).complete({
      school: {
        code: 'DEMO',
        nameTh: 'โรงเรียนสาธิตตัวอย่าง (ข้อมูลสาธิต)',
        nameEn: 'Demo School',
        address: '',
        phone: '',
        email: '',
      },
      academicYear: { name: '2569', startDate: '2026-05-01', endDate: '2027-04-30' },
      semester: {
        name: 'ภาคเรียนที่ 1',
        termNo: 1,
        startDate: '2026-05-01',
        endDate: '2026-10-31',
      },
      admin: { username: 'demo.admin', password },
    })
    const auth = new AuthService(new AuthRepository(database.db))
    await auth.login(1, { username: 'demo.admin', password })
    const seeded = database.db.transaction(() => {
      const academics = new AcademicService(database.db, auth)
      seedAcademics(academics, 1)
      seedAssessments(academics, new AssessmentService(database.db, auth), 1)
      seedTimetable(academics, new TimetableService(database.db, auth), 1)
      seedStudents(
        academics,
        new StudentService(database.db, auth),
        new EnrollmentService(database.db, auth),
        1,
      )
      const attendance = seedAttendance(
        academics,
        new TimetableService(database.db, auth),
        new AttendanceService(database.db, auth),
        1,
      )
      return {
        attendance,
        ...seedScores(academics, new ScoresService(database.db, auth), 1),
        ...seedInvoices(new BillingService(database.db, auth), 1),
        ...seedPayments(
          new BillingService(database.db, auth),
          new PaymentService(database.db, auth),
          1,
        ),
      }
    })
    console.log(
      `Demo school created in .local/demo. Username: demo.admin\nOne-time generated development password: ${password}\nSeeded 5 teachers, 4 levels, 3 classrooms, 5 subjects and 15 courses with weekly timetables. Also seeded 30 students, 15 shared guardians and annual enrollments. Seeded ${seeded.attendance} attendance sessions. Seeded 45 assessment definitions, ${seeded.sheets} score sheets and ${seeded.finalized} finalized course result. Seeded ${seeded.invoices} invoices (${seeded.cancelledInvoices} cancelled) and two fee types. Seeded ${seeded.drafts} invoice drafts (${seeded.cancelledDrafts} cancelled). Seeded ${seeded.receipts} payments (${seeded.cancelledPayments} cancelled), including partial and full allocations.`,
    )
  } finally {
    database.close()
  }
}
main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Demo seed failed')
  process.exitCode = 1
})
