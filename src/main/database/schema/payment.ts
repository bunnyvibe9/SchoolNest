import { sql } from 'drizzle-orm'
import {
  sqliteTable,
  text,
  real,
  integer,
  primaryKey,
  uniqueIndex,
  index,
  check,
} from 'drizzle-orm/sqlite-core'
import { school, timestamps } from './school'
import { student } from './student'
import { invoice } from './billing'
export const payment = sqliteTable(
  'payment',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => school.id, { onDelete: 'restrict' }),
    studentId: text('student_id')
      .notNull()
      .references(() => student.id, { onDelete: 'restrict' }),
    studentCode: text('student_code').notNull(),
    studentName: text('student_name').notNull(),
    requestId: text('request_id').notNull(),
    requestHash: text('request_hash').notNull(),
    number: text('number').notNull(),
    date: text('date').notNull(),
    method: text('method', { enum: ['cash', 'transfer', 'card'] }).notNull(),
    reference: text('reference').notNull(),
    note: text('note').notNull(),
    amount: real('amount').notNull(),
    status: text('status', { enum: ['posted', 'cancelled'] })
      .notNull()
      .default('posted'),
    reason: text('reason').notNull().default(''),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('payment_request').on(t.schoolId, t.requestId),
    uniqueIndex('payment_number').on(t.schoolId, t.number),
    index('payment_school_date').on(t.schoolId, t.date),
    index('payment_student').on(t.studentId),
    check('payment_amount', sql`${t.amount} > 0 AND ${t.amount} <= 999999999.99`),
    check('payment_status', sql`${t.status} IN ('posted','cancelled')`),
    check('payment_method', sql`${t.method} IN ('cash','transfer','card')`),
  ],
)
export const paymentAllocation = sqliteTable(
  'payment_allocation',
  {
    paymentId: text('payment_id')
      .notNull()
      .references(() => payment.id, { onDelete: 'restrict' }),
    invoiceId: text('invoice_id')
      .notNull()
      .references(() => invoice.id, { onDelete: 'restrict' }),
    invoiceNumber: text('invoice_number').notNull(),
    amount: real('amount').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.paymentId, t.invoiceId] }),
    index('payment_allocation_invoice').on(t.invoiceId),
    check('allocation_amount', sql`${t.amount} > 0 AND ${t.amount} <= 999999999.99`),
  ],
)
export const paymentNumberCounter = sqliteTable(
  'payment_number_counter',
  {
    schoolId: text('school_id')
      .notNull()
      .references(() => school.id, { onDelete: 'restrict' }),
    year: integer('year').notNull(),
    sequence: integer('sequence').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.schoolId, t.year] }),
    check(
      'payment_counter_year',
      sql`${t.year} BETWEEN 1 AND 9999 AND ${t.year} = CAST(${t.year} AS INTEGER)`,
    ),
    check(
      'payment_sequence',
      sql`${t.sequence} BETWEEN 1 AND 999999999 AND ${t.sequence} = CAST(${t.sequence} AS INTEGER)`,
    ),
  ],
)
