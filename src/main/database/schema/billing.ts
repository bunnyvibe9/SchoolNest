import { sql } from 'drizzle-orm'
import {
  sqliteTable,
  text,
  integer,
  real,
  check,
  uniqueIndex,
  index,
  primaryKey,
} from 'drizzle-orm/sqlite-core'
import { school, timestamps } from './school'
import { student } from './student'
export const feeType = sqliteTable(
  'fee_type',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => school.id, { onDelete: 'restrict' }),
    code: text('code').notNull(),
    name: text('name').notNull(),
    defaultAmount: real('default_amount').notNull(),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('fee_school_code').on(t.schoolId, t.code),
    check('fee_amount', sql`${t.defaultAmount} >= 0 AND ${t.defaultAmount} <= 999999999.99`),
    check('fee_active', sql`${t.active} IN (0,1)`),
  ],
)
export const invoiceNumberCounter = sqliteTable(
  'invoice_number_counter',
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
      'invoice_sequence',
      sql`${t.sequence} BETWEEN 1 AND 999999999 AND ${t.sequence} = CAST(${t.sequence} AS INTEGER)`,
    ),
    check(
      'invoice_counter_year',
      sql`${t.year} BETWEEN 1 AND 9999 AND ${t.year} = CAST(${t.year} AS INTEGER)`,
    ),
  ],
)
export const invoice = sqliteTable(
  'invoice',
  {
    id: text('id').primaryKey(),
    schoolId: text('school_id')
      .notNull()
      .references(() => school.id, { onDelete: 'restrict' }),
    studentId: text('student_id')
      .notNull()
      .references(() => student.id, { onDelete: 'restrict' }),
    requestId: text('request_id').notNull(),
    requestHash: text('request_hash').notNull(),
    number: text('number').notNull(),
    studentCode: text('student_code').notNull(),
    studentName: text('student_name').notNull(),
    schoolName: text('school_name').notNull(),
    schoolAddress: text('school_address').notNull(),
    issueDate: text('issue_date').notNull(),
    dueDate: text('due_date').notNull(),
    note: text('note').notNull(),
    subtotal: real('subtotal').notNull(),
    discount: real('discount').notNull(),
    total: real('total').notNull(),
    status: text('status', { enum: ['issued', 'cancelled'] })
      .notNull()
      .default('issued'),
    reason: text('reason').notNull().default(''),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex('invoice_school_number').on(t.schoolId, t.number),
    uniqueIndex('invoice_request').on(t.schoolId, t.requestId),
    index('invoice_student').on(t.studentId, t.issueDate),
    index('invoice_school_date').on(t.schoolId, t.issueDate),
    check('invoice_status', sql`${t.status} IN ('issued','cancelled')`),
    check(
      'invoice_money',
      sql`${t.subtotal} BETWEEN 0 AND 999999999.99 AND ${t.discount} BETWEEN 0 AND ${t.subtotal} AND ${t.total} BETWEEN 0 AND 999999999.99`,
    ),
    check('invoice_dates', sql`${t.dueDate} >= ${t.issueDate}`),
  ],
)
export const invoiceItem = sqliteTable(
  'invoice_item',
  {
    id: text('id').primaryKey(),
    invoiceId: text('invoice_id')
      .notNull()
      .references(() => invoice.id, { onDelete: 'restrict' }),
    feeTypeId: text('fee_type_id')
      .notNull()
      .references(() => feeType.id, { onDelete: 'restrict' }),
    sortOrder: integer('sort_order').notNull(),
    feeCode: text('fee_code').notNull(),
    feeName: text('fee_name').notNull(),
    description: text('description').notNull(),
    quantity: real('quantity').notNull(),
    unitPrice: real('unit_price').notNull(),
    amount: real('amount').notNull(),
  },
  (t) => [
    uniqueIndex('invoice_item_order').on(t.invoiceId, t.sortOrder),
    check(
      'invoice_item_money',
      sql`${t.quantity} > 0 AND ${t.quantity} <= 999999.999 AND ${t.unitPrice} BETWEEN 0 AND 999999999.99 AND ${t.amount} BETWEEN 0 AND 999999999.99`,
    ),
  ],
)
