import { Decimal } from 'decimal.js'
import { and, count, desc, eq, sql, getTableColumns } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import type { SchoolDatabase } from '../database/database'
import { feeType, invoice, invoiceItem, invoiceNumberCounter } from '../database/schema/billing'
import { student } from '../database/schema/student'
import { school } from '../database/schema/school'
import { search } from './search'
import type { ListInput } from '../../shared/schemas/user'
import type {
  FeeListInput,
  FeeSaveInput,
  InvoiceListInput,
  InvoiceSnapshot,
  FinanceReport,
} from '../../shared/schemas/billing'
export const paidCents = sql<number>`coalesce((SELECT sum(CAST(round(pa.amount * 100) AS INTEGER)) FROM payment_allocation pa JOIN payment p ON p.id = pa.payment_id WHERE pa.invoice_id = invoice.id AND p.status = 'posted'), 0)`
export function invoiceBalance(total: number, paid: number, status: string) {
  return {
    paid: new Decimal(paid).div(100).toFixed(2),
    balance:
      status === 'cancelled'
        ? '0.00'
        : new Decimal(total).minus(new Decimal(paid).div(100)).toFixed(2),
  }
}
export class BillingRepository {
  constructor(private readonly db: SchoolDatabase) {}
  report(schoolId: string, date: string): FinanceReport {
    // Sum integer satang in SQLite and return TEXT: aggregate totals may exceed JS safe integers.
    const rows = this.db.all<{
      bucket: number
      count: number
      outstanding: number
      billed: string
      paid: string
      balance: string
    }>(sql`
      WITH balances AS (
        SELECT CAST(round(total*100) AS INTEGER) AS billed, ${paidCents} AS paid,
          CAST(julianday(${date})-julianday(due_date) AS INTEGER) AS days
        FROM invoice WHERE school_id=${schoolId} AND status='issued'
      )
      SELECT CASE WHEN days<=0 THEN 0 WHEN days<=30 THEN 1 WHEN days<=60 THEN 2
        WHEN days<=90 THEN 3 WHEN days<=120 THEN 4 ELSE 5 END AS bucket,
        count(*) AS count, sum(CASE WHEN billed>paid THEN 1 ELSE 0 END) AS outstanding,
        CAST(sum(billed) AS TEXT) AS billed, CAST(sum(paid) AS TEXT) AS paid,
        CAST(sum(billed-paid) AS TEXT) AS balance
      FROM balances GROUP BY bucket ORDER BY bucket
    `)
    const total = (key: 'billed' | 'paid' | 'balance') =>
      rows
        .reduce((sum, row) => sum.plus(row[key]), new Decimal(0))
        .div(100)
        .toFixed(2)
    return {
      date,
      invoiceCount: rows.reduce((sum, row) => sum + row.count, 0),
      billed: total('billed'),
      paid: total('paid'),
      balance: total('balance'),
      aging: Array.from({ length: 6 }, (_, bucket) => {
        const row = rows.find((r) => r.bucket === bucket)
        return {
          id: String(bucket),
          count: row?.outstanding ?? 0,
          balance: new Decimal(row?.balance ?? 0).div(100).toFixed(2),
        }
      }),
    }
  }
  fees(schoolId: string, input: FeeListInput) {
    const where = and(
      eq(feeType.schoolId, schoolId),
      input.active === undefined ? undefined : eq(feeType.active, input.active),
      search([feeType.code, feeType.name], input.search),
    )
    return {
      items: this.db
        .select({
          id: feeType.id,
          code: feeType.code,
          name: feeType.name,
          defaultAmount: feeType.defaultAmount,
          active: feeType.active,
          updatedAt: feeType.updatedAt,
        })
        .from(feeType)
        .where(where)
        .orderBy(feeType.code, feeType.id)
        .limit(input.pageSize)
        .offset((input.page - 1) * input.pageSize)
        .all()
        .map((row) => ({ ...row, defaultAmount: row.defaultAmount.toFixed(2) })),
      total: this.db.select({ n: count() }).from(feeType).where(where).get()!.n,
    }
  }
  fee(schoolId: string, id: string) {
    return this.db
      .select()
      .from(feeType)
      .where(and(eq(feeType.schoolId, schoolId), eq(feeType.id, id)))
      .get()
  }
  saveFee(schoolId: string, id: string, input: FeeSaveInput, now: string) {
    const values = {
      code: input.code,
      name: input.name,
      defaultAmount: Number(input.defaultAmount),
      active: input.active,
      updatedAt: now,
    }
    if (input.id) this.db.update(feeType).set(values).where(eq(feeType.id, id)).run()
    else
      this.db
        .insert(feeType)
        .values({ ...values, id, schoolId, createdAt: now })
        .run()
  }
  students(schoolId: string, input: ListInput) {
    const where = and(
      eq(student.schoolId, schoolId),
      search([student.studentCode, student.firstName, student.lastName], input.search),
    )
    return {
      items: this.db
        .select({
          id: student.id,
          label: sql<string>`${student.studentCode} || ' ' || ${student.firstName} || ' ' || ${student.lastName}`,
        })
        .from(student)
        .where(where)
        .orderBy(student.studentCode, student.id)
        .limit(input.pageSize)
        .offset((input.page - 1) * input.pageSize)
        .all(),
      total: this.db.select({ n: count() }).from(student).where(where).get()!.n,
    }
  }
  student(schoolId: string, id: string) {
    return this.db
      .select({
        id: student.id,
        studentCode: student.studentCode,
        firstName: student.firstName,
        lastName: student.lastName,
      })
      .from(student)
      .where(and(eq(student.schoolId, schoolId), eq(student.id, id)))
      .get()
  }
  school(id: string) {
    return this.db
      .select({ name: school.nameTh, address: school.address })
      .from(school)
      .where(eq(school.id, id))
      .get()
  }
  list(schoolId: string, input: InvoiceListInput) {
    const where = and(
      eq(invoice.schoolId, schoolId),
      input.status ? eq(invoice.status, input.status) : undefined,
      input.studentId ? eq(invoice.studentId, input.studentId) : undefined,
      input.outstanding
        ? and(eq(invoice.status, 'issued'), sql`round(${invoice.total} * 100) > ${paidCents}`)
        : undefined,
      search([invoice.number, invoice.studentCode, invoice.studentName], input.search),
    )
    return {
      items: this.db
        .select({
          id: invoice.id,
          number: invoice.number,
          studentId: invoice.studentId,
          studentCode: invoice.studentCode,
          studentName: invoice.studentName,
          issueDate: invoice.issueDate,
          dueDate: invoice.dueDate,
          total: invoice.total,
          paidCents,
          status: invoice.status,
          updatedAt: invoice.updatedAt,
        })
        .from(invoice)
        .where(where)
        .orderBy(desc(invoice.issueDate), desc(invoice.createdAt), invoice.id)
        .limit(input.pageSize)
        .offset((input.page - 1) * input.pageSize)
        .all()
        .map(({ paidCents, ...row }) => ({
          ...row,
          ...invoiceBalance(row.total, paidCents, row.status),
          total: row.total.toFixed(2),
        })),
      total: this.db.select({ n: count() }).from(invoice).where(where).get()!.n,
    }
  }
  find(schoolId: string, id: string) {
    return this.db
      .select({ ...getTableColumns(invoice), paidCents })
      .from(invoice)
      .where(and(eq(invoice.schoolId, schoolId), eq(invoice.id, id)))
      .get()
  }
  byRequest(schoolId: string, id: string) {
    return this.db
      .select({ id: invoice.id, requestHash: invoice.requestHash })
      .from(invoice)
      .where(and(eq(invoice.schoolId, schoolId), eq(invoice.requestId, id)))
      .get()
  }
  items(id: string) {
    return this.db
      .select({
        feeTypeId: invoiceItem.feeTypeId,
        feeCode: invoiceItem.feeCode,
        feeName: invoiceItem.feeName,
        description: invoiceItem.description,
        quantity: invoiceItem.quantity,
        unitPrice: invoiceItem.unitPrice,
        amount: invoiceItem.amount,
      })
      .from(invoiceItem)
      .where(eq(invoiceItem.invoiceId, id))
      .orderBy(invoiceItem.sortOrder)
      .all()
      .map((row) => ({
        ...row,
        quantity: row.quantity.toFixed(3),
        unitPrice: row.unitPrice.toFixed(2),
        amount: row.amount.toFixed(2),
      }))
  }
  nextNumber(schoolId: string, year: number) {
    const row = this.db
      .insert(invoiceNumberCounter)
      .values({ schoolId, year, sequence: 1 })
      .onConflictDoUpdate({
        target: [invoiceNumberCounter.schoolId, invoiceNumberCounter.year],
        set: { sequence: sql`${invoiceNumberCounter.sequence} + 1` },
      })
      .returning({ sequence: invoiceNumberCounter.sequence })
      .get()
    return `INV-${year}-${String(row.sequence).padStart(6, '0')}`
  }
  issue(
    schoolId: string,
    id: string,
    number: string,
    requestId: string,
    requestHash: string,
    snapshot: InvoiceSnapshot,
    now: string,
  ) {
    const { items, ...header } = snapshot
    this.db
      .insert(invoice)
      .values({
        ...header,
        id,
        schoolId,
        number,
        requestId,
        requestHash,
        subtotal: Number(header.subtotal),
        discount: Number(header.discount),
        total: Number(header.total),
        createdAt: now,
        updatedAt: now,
      })
      .run()
    for (const [sortOrder, row] of items.entries())
      this.db
        .insert(invoiceItem)
        .values({
          ...row,
          id: randomUUID(),
          invoiceId: id,
          sortOrder,
          quantity: Number(row.quantity),
          unitPrice: Number(row.unitPrice),
          amount: Number(row.amount),
        })
        .run()
  }
  cancel(id: string, reason: string, now: string) {
    this.db
      .update(invoice)
      .set({ status: 'cancelled', reason, updatedAt: now })
      .where(eq(invoice.id, id))
      .run()
  }
}
