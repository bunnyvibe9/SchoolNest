import { and, count, desc, eq, sql } from 'drizzle-orm'
import type { SchoolDatabase } from '../database/database'
import { invoiceDraft } from '../database/schema/invoice-draft'
import { search } from './search'
import { nextVersion } from './version'
import type {
  InvoiceDraftInput,
  InvoiceSnapshot,
  InvoiceDraftListInput,
  InvoiceDraftSummary,
  SavedInvoiceDraft,
} from '../../shared/schemas/billing'
const studentCode = sql<string>`json_extract(${invoiceDraft.snapshot}, '$.studentCode')`
const studentName = sql<string>`json_extract(${invoiceDraft.snapshot}, '$.studentName')`
export class InvoiceDraftRepository {
  constructor(private readonly db: SchoolDatabase) {}
  find(schoolId: string, id: string): SavedInvoiceDraft | undefined {
    const row = this.db
      .select()
      .from(invoiceDraft)
      .where(and(eq(invoiceDraft.schoolId, schoolId), eq(invoiceDraft.id, id)))
      .get()
    if (!row) return
    return {
      id: row.id,
      data: row.data,
      snapshot: row.snapshot,
      status: row.status,
      invoiceId: row.invoiceId,
      reason: row.reason,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }
  }
  list(schoolId: string, input: InvoiceDraftListInput) {
    const where = and(
      eq(invoiceDraft.schoolId, schoolId),
      input.status ? eq(invoiceDraft.status, input.status) : undefined,
      search([studentCode, studentName], input.search),
    )
    const items: InvoiceDraftSummary[] = this.db
      .select({
        id: invoiceDraft.id,
        studentCode,
        studentName,
        issueDate: sql<string>`json_extract(${invoiceDraft.snapshot}, '$.issueDate')`,
        total: sql<string>`json_extract(${invoiceDraft.snapshot}, '$.total')`,
        status: invoiceDraft.status,
        updatedAt: invoiceDraft.updatedAt,
      })
      .from(invoiceDraft)
      .where(where)
      .orderBy(desc(invoiceDraft.updatedAt), invoiceDraft.id)
      .limit(input.pageSize)
      .offset((input.page - 1) * input.pageSize)
      .all()
    return { items, total: this.db.select({ n: count() }).from(invoiceDraft).where(where).get()!.n }
  }
  save(
    schoolId: string,
    data: InvoiceDraftInput,
    snapshot: InvoiceSnapshot,
    now: string,
    update: boolean,
  ) {
    const values = { studentId: data.studentId, data, snapshot, updatedAt: now }
    if (update)
      this.db.update(invoiceDraft).set(values).where(eq(invoiceDraft.id, data.requestId)).run()
    else
      this.db
        .insert(invoiceDraft)
        .values({ ...values, id: data.requestId, schoolId, createdAt: now })
        .run()
  }
  transition(id: string, invoiceId: string | null, reason = '') {
    this.db
      .update(invoiceDraft)
      .set({
        status: invoiceId ? 'issued' : 'cancelled',
        invoiceId,
        reason,
        updatedAt: nextVersion(invoiceDraft.updatedAt),
      })
      .where(eq(invoiceDraft.id, id))
      .run()
  }
}
