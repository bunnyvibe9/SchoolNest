import { and, count, desc, eq, sql } from 'drizzle-orm'
import type { SchoolDatabase } from '../database/database'
import { payment, paymentAllocation, paymentNumberCounter } from '../database/schema/payment'
import { invoice } from '../database/schema/billing'
import { nextVersion } from './version'
import { search } from './search'
import type { PaymentListInput } from '../../shared/schemas/payment'
export class PaymentRepository {
  constructor(private readonly db: SchoolDatabase) {}
  find(schoolId: string, id: string) {
    return this.db
      .select()
      .from(payment)
      .where(and(eq(payment.schoolId, schoolId), eq(payment.id, id)))
      .get()
  }
  byRequest(schoolId: string, id: string) {
    return this.db
      .select({ id: payment.id, requestHash: payment.requestHash })
      .from(payment)
      .where(and(eq(payment.schoolId, schoolId), eq(payment.requestId, id)))
      .get()
  }
  list(schoolId: string, input: PaymentListInput) {
    const where = and(
      eq(payment.schoolId, schoolId),
      input.studentId ? eq(payment.studentId, input.studentId) : undefined,
      input.status ? eq(payment.status, input.status) : undefined,
      search(
        [payment.number, payment.studentCode, payment.studentName, payment.reference],
        input.search,
      ),
    )
    return {
      items: this.db
        .select({
          id: payment.id,
          number: payment.number,
          studentId: payment.studentId,
          studentCode: payment.studentCode,
          studentName: payment.studentName,
          date: payment.date,
          method: payment.method,
          amount: payment.amount,
          status: payment.status,
          updatedAt: payment.updatedAt,
        })
        .from(payment)
        .where(where)
        .orderBy(desc(payment.date), desc(payment.createdAt), payment.id)
        .limit(input.pageSize)
        .offset((input.page - 1) * input.pageSize)
        .all()
        .map((row) => ({ ...row, amount: row.amount.toFixed(2) })),
      total: this.db.select({ n: count() }).from(payment).where(where).get()!.n,
    }
  }
  allocations(id: string) {
    return this.db
      .select({
        invoiceId: paymentAllocation.invoiceId,
        invoiceNumber: paymentAllocation.invoiceNumber,
        amount: paymentAllocation.amount,
      })
      .from(paymentAllocation)
      .where(eq(paymentAllocation.paymentId, id))
      .orderBy(paymentAllocation.invoiceNumber)
      .all()
      .map((row) => ({ ...row, amount: row.amount.toFixed(2) }))
  }
  number(schoolId: string, year: number) {
    const row = this.db
      .insert(paymentNumberCounter)
      .values({ schoolId, year, sequence: 1 })
      .onConflictDoUpdate({
        target: [paymentNumberCounter.schoolId, paymentNumberCounter.year],
        set: { sequence: sql`${paymentNumberCounter.sequence} + 1` },
      })
      .returning({ n: paymentNumberCounter.sequence })
      .get()
    return `RCPT-${String(year).padStart(4, '0')}-${String(row.n).padStart(6, '0')}`
  }
  create(
    row: typeof payment.$inferInsert,
    allocations: { invoiceId: string; invoiceNumber: string; amount: string }[],
  ) {
    this.db.insert(payment).values(row).run()
    for (const a of allocations) {
      this.db
        .insert(paymentAllocation)
        .values({ ...a, paymentId: row.id, amount: Number(a.amount) })
        .run()
      this.touch(a.invoiceId)
    }
  }
  private touch(id: string) {
    this.db
      .update(invoice)
      .set({ updatedAt: nextVersion(invoice.updatedAt) })
      .where(eq(invoice.id, id))
      .run()
  }
  cancel(id: string, reason: string, now: string) {
    this.db
      .update(payment)
      .set({ status: 'cancelled', reason, updatedAt: now })
      .where(eq(payment.id, id))
      .run()
    for (const a of this.allocations(id)) this.touch(a.invoiceId)
  }
}
