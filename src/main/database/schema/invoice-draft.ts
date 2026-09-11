import { sql } from 'drizzle-orm'
import { sqliteTable, text, index, uniqueIndex, check } from 'drizzle-orm/sqlite-core'
import { school, timestamps } from './school'
import { student } from './student'
import { invoice } from './billing'
import type { InvoiceDraftInput, InvoiceSnapshot } from '../../../shared/schemas/billing'
export const invoiceDraft = sqliteTable(
  'invoice_draft',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => school.id, { onDelete: 'restrict' }),
    studentId: text('student_id')
      .notNull()
      .references(() => student.id, { onDelete: 'restrict' }),
    data: text('data', { mode: 'json' }).$type<InvoiceDraftInput>().notNull(),
    snapshot: text('snapshot', { mode: 'json' }).$type<InvoiceSnapshot>().notNull(),
    status: text('status', { enum: ['draft', 'issued', 'cancelled'] })
      .notNull()
      .default('draft'),
    invoiceId: text('invoice_id').references(() => invoice.id, { onDelete: 'restrict' }),
    reason: text('reason').notNull().default(''),
    ...timestamps(),
  },
  (t) => [
    index('invoice_draft_school').on(t.schoolId, t.updatedAt),
    uniqueIndex('invoice_draft_issued').on(t.invoiceId),
    check(
      'invoice_draft_state',
      sql`(${t.status} = 'issued' AND ${t.invoiceId} IS NOT NULL) OR (${t.status} IN ('draft','cancelled') AND ${t.invoiceId} IS NULL)`,
    ),
  ],
)
