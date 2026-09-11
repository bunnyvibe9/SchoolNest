import { and, eq, ne, isNull, sql, type SQL } from 'drizzle-orm'
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core'
import type { SchoolDatabase } from '../database/database'
import type { ExportInput } from '../../shared/schemas/export'
import { studentDataSchema } from '../../shared/schemas/student'
import { StudentRepository } from './student.repository'
import { attendanceRecord, attendanceSession } from '../database/schema/attendance'
import { gradeRevision } from '../database/schema/scores'
import { course } from '../database/schema/teaching'
import { invoice } from '../database/schema/billing'
import { payment, paymentAllocation } from '../database/schema/payment'
import { attendanceScope } from './attendance.repository'
import { assignedAcademicFilter } from './academic-scope'
import { invoiceBalance, paidCents } from './billing.repository'
import { search } from './search'
export interface ExportTable {
  columns: string[]
  rows: (string | number | boolean | null)[][]
}
export class ExportRepository {
  constructor(private readonly db: SchoolDatabase) {}
  rows(schoolId: string, input: ExportInput, date: string, employeeId?: string): ExportTable {
    const range = (column: AnySQLiteColumn | SQL) =>
      and(
        input.from ? sql`${column} >= ${input.from}` : undefined,
        input.to ? sql`${column} <= ${input.to}` : undefined,
      )
    if (input.kind === 'students') {
      const columns = Object.keys(
        studentDataSchema.shape,
      ) as (keyof typeof studentDataSchema.shape)[]
      const rows = new StudentRepository(this.db).exportRows(
        schoolId,
        {
          page: 1,
          pageSize: 100,
          search: input.search,
          ...(!input.includeHistory ? { active: true } : {}),
        },
        date,
        employeeId,
      )
      return { columns, rows: rows.map((row) => columns.map((key) => row[key])) }
    }
    if (input.kind === 'attendance') {
      const rows = this.db
        .select({
          sessionId: attendanceSession.id,
          date: attendanceSession.date,
          start: attendanceSession.startTime,
          end: attendanceSession.endTime,
          course: attendanceSession.label,
          sessionStatus: attendanceSession.status,
          studentCode: attendanceRecord.studentCode,
          studentName: attendanceRecord.studentName,
          mark: attendanceRecord.status,
          note: attendanceRecord.note,
          creationReason: attendanceSession.creationNote,
          reason: attendanceSession.reason,
        })
        .from(attendanceSession)
        .innerJoin(course, eq(course.id, attendanceSession.courseId))
        .innerJoin(attendanceRecord, eq(attendanceRecord.sessionId, attendanceSession.id))
        .where(
          and(
            eq(course.schoolId, schoolId),
            attendanceScope(course.id, employeeId),
            range(attendanceSession.date),
            input.includeHistory ? undefined : ne(attendanceSession.status, 'cancelled'),
            search(
              [attendanceSession.label, attendanceRecord.studentCode, attendanceRecord.studentName],
              input.search,
            ),
          ),
        )
        .orderBy(
          attendanceSession.date,
          attendanceSession.startTime,
          attendanceSession.id,
          attendanceRecord.studentId,
        )
        .limit(10001)
        .all()
      return {
        columns: [
          'sessionId',
          'date',
          'start',
          'end',
          'course',
          'sessionStatus',
          'studentCode',
          'studentName',
          'mark',
          'note',
          'creationReason',
          'reason',
        ],
        rows: rows.map((r) => [
          r.sessionId,
          r.date,
          r.start,
          r.end,
          r.course,
          r.sessionStatus,
          r.studentCode,
          r.studentName,
          r.mark,
          r.note,
          r.creationReason,
          r.reason,
        ]),
      }
    }
    if (input.kind === 'grades') {
      const label = sql<string>`json_extract(${gradeRevision.payload},'$.label')`,
        rosterDate = sql<string>`json_extract(${gradeRevision.payload},'$.rosterDate')`,
        code = sql<string>`json_extract(export_result.value,'$.studentCode')`,
        name = sql<string>`json_extract(export_result.value,'$.studentName')`
      const rows = this.db
        .select({
          revisionId: gradeRevision.id,
          label,
          rosterDate,
          maxScore: sql<string>`json_extract(${gradeRevision.payload},'$.maxScore')`,
          createdAt: gradeRevision.createdAt,
          reopenedAt: gradeRevision.reopenedAt,
          reason: gradeRevision.reason,
          studentCode: code,
          studentName: name,
          percentage: sql<string>`json_extract(export_result.value,'$.percentage')`,
          coursePoints: sql<string>`json_extract(export_result.value,'$.coursePoints')`,
          grade: sql<string>`json_extract(export_result.value,'$.grade')`,
          gradePoint: sql<string>`json_extract(export_result.value,'$.gradePoint')`,
        })
        .from(gradeRevision)
        .innerJoin(course, eq(course.id, gradeRevision.courseId))
        .innerJoin(sql`json_each(${gradeRevision.payload},'$.results') AS export_result`, sql`1=1`)
        .where(
          and(
            eq(course.schoolId, schoolId),
            employeeId ? assignedAcademicFilter('course', course.id, employeeId) : undefined,
            range(rosterDate),
            input.includeHistory ? undefined : isNull(gradeRevision.reopenedAt),
            search([label, code, name], input.search),
          ),
        )
        .orderBy(gradeRevision.createdAt, gradeRevision.id, code)
        .limit(10001)
        .all()
      return {
        columns: [
          'revisionId',
          'course',
          'rosterDate',
          'maxScore',
          'createdAtUTC',
          'reopenedAtUTC',
          'reason',
          'studentCode',
          'studentName',
          'percentage',
          'coursePoints',
          'grade',
          'gradePoint',
        ],
        rows: rows.map((r) => [
          r.revisionId,
          r.label,
          r.rosterDate,
          r.maxScore,
          r.createdAt,
          r.reopenedAt,
          r.reason,
          r.studentCode,
          r.studentName,
          r.percentage,
          r.coursePoints,
          r.grade,
          r.gradePoint,
        ]),
      }
    }
    if (input.kind === 'invoices') {
      const rows = this.db
        .select({
          id: invoice.id,
          number: invoice.number,
          studentCode: invoice.studentCode,
          studentName: invoice.studentName,
          issueDate: invoice.issueDate,
          dueDate: invoice.dueDate,
          total: invoice.total,
          paid: paidCents,
          status: invoice.status,
          reason: invoice.reason,
        })
        .from(invoice)
        .where(
          and(
            eq(invoice.schoolId, schoolId),
            range(invoice.issueDate),
            input.includeHistory ? undefined : eq(invoice.status, 'issued'),
            search([invoice.number, invoice.studentCode, invoice.studentName], input.search),
          ),
        )
        .orderBy(invoice.issueDate, invoice.number, invoice.id)
        .limit(10001)
        .all()
      return {
        columns: [
          'id',
          'number',
          'studentCode',
          'studentName',
          'issueDate',
          'dueDate',
          'totalTHB',
          'paidTHB',
          'balanceTHB',
          'status',
          'reason',
        ],
        rows: rows.map((r) => {
          const balance = invoiceBalance(r.total, r.paid, r.status)
          return [
            r.id,
            r.number,
            r.studentCode,
            r.studentName,
            r.issueDate,
            r.dueDate,
            r.total.toFixed(2),
            balance.paid,
            balance.balance,
            r.status,
            r.reason,
          ]
        }),
      }
    }
    const rows = this.db
      .select({
        id: payment.id,
        number: payment.number,
        date: payment.date,
        studentCode: payment.studentCode,
        studentName: payment.studentName,
        method: payment.method,
        reference: payment.reference,
        status: payment.status,
        invoiceNumber: paymentAllocation.invoiceNumber,
        amount: paymentAllocation.amount,
        reason: payment.reason,
      })
      .from(payment)
      .innerJoin(paymentAllocation, eq(paymentAllocation.paymentId, payment.id))
      .where(
        and(
          eq(payment.schoolId, schoolId),
          range(payment.date),
          input.includeHistory ? undefined : eq(payment.status, 'posted'),
          search(
            [
              payment.number,
              payment.studentCode,
              payment.studentName,
              payment.reference,
              paymentAllocation.invoiceNumber,
            ],
            input.search,
          ),
        ),
      )
      .orderBy(payment.date, payment.number, paymentAllocation.invoiceId)
      .limit(10001)
      .all()
    return {
      columns: [
        'paymentId',
        'receiptNumber',
        'date',
        'studentCode',
        'studentName',
        'method',
        'reference',
        'status',
        'invoiceNumber',
        'allocatedTHB',
        'reason',
      ],
      rows: rows.map((r) => [
        r.id,
        r.number,
        r.date,
        r.studentCode,
        r.studentName,
        r.method,
        r.reference,
        r.status,
        r.invoiceNumber,
        r.amount.toFixed(2),
        r.reason,
      ]),
    }
  }
}
