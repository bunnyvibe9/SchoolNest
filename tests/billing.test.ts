import { ExportService } from '../src/main/services/export.service'
import { invoiceDraft } from '../src/main/database/schema/invoice-draft'
import { PaymentService } from '../src/main/services/payment.service'
import {
  payment,
  paymentAllocation,
  paymentNumberCounter,
} from '../src/main/database/schema/payment'
import { paymentCreateSchema, type PaymentCreateInput } from '../src/shared/schemas/payment'
import { seedPayments } from '../scripts/seed-payments'
import { seedInvoices } from '../scripts/seed-invoices'
import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { openDatabase } from '../src/main/database/database'
import { SetupService } from '../src/main/services/setup.service'
import { AuthService } from '../src/main/services/auth.service'
import { AuthRepository } from '../src/main/repositories/auth.repository'
import { StudentService } from '../src/main/services/student.service'
import { BillingService } from '../src/main/services/billing.service'
import { RoleService } from '../src/main/services/role.service'
import { UserService } from '../src/main/services/user.service'
import { invoiceAmounts } from '../src/main/services/invoice-calculation'
import { school } from '../src/main/database/schema/school'
import { student } from '../src/main/database/schema/student'
import {
  invoice,
  feeType,
  invoiceNumberCounter,
  invoiceItem,
} from '../src/main/database/schema/billing'
import {
  invoiceDraftSchema,
  type InvoiceDraftInput,
  type FeeItem,
} from '../src/shared/schemas/billing'
import { billingStudent, setupInput } from './fixtures'
let directory: string,
  connection: ReturnType<typeof openDatabase>,
  auth: AuthService,
  service: BillingService,
  studentId: string,
  fee: FeeItem
const query = { page: 1, pageSize: 25, search: '' }
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-06-15T05:00:00Z'))
  directory = mkdtempSync(join(tmpdir(), 'school-billing-'))
  connection = openDatabase(join(directory, 'school.db'), resolve('src/main/database/migrations'))
  await new SetupService(connection.db).complete(setupInput)
  auth = new AuthService(new AuthRepository(connection.db))
  await auth.login(1, setupInput.admin)
  studentId = new StudentService(connection.db, auth).save(1, {
    data: billingStudent,
    guardians: [],
  }).id
  service = new BillingService(connection.db, auth)
  fee = service.saveFee(1, {
    code: 'TUITION',
    name: 'ค่าเล่าเรียน',
    defaultAmount: '1000',
    active: true,
  })
})
afterEach(() => {
  vi.useRealTimers()
  connection.close()
  rmSync(directory, { recursive: true, force: true })
})
function draft(): InvoiceDraftInput {
  return {
    requestId: randomUUID(),
    studentId,
    issueDate: '2026-06-01',
    dueDate: '2026-06-30',
    note: 'ข้อมูลทดสอบ',
    discount: '0',
    items: [{ feeTypeId: fee.id, description: 'ภาคเรียนแรก', quantity: '1', unitPrice: '1000' }],
  }
}
function issue(input = draft()) {
  return service.issue(1, { ...input, fingerprint: service.preview(1, input).fingerprint })
}
it('reports current satang totals and every aging boundary, excluding drafts and cancellations', async () => {
  expect(service.report(1)).toMatchObject({
    date: '2026-06-15',
    invoiceCount: 0,
    billed: '0.00',
    paid: '0.00',
    balance: '0.00',
  })
  const bills = [-1, 0, 1, 30, 31, 60, 61, 90, 91, 120, 121].map((days) => {
    const input = draft()
    input.issueDate = '2025-01-01'
    input.dueDate = new Date(Date.parse('2026-06-15T00:00:00Z') - days * 86400000)
      .toISOString()
      .slice(0, 10)
    input.items[0]!.unitPrice = '0.01'
    return issue(input)
  })
  expect(service.report(1).aging.map((r) => r.count)).toEqual([2, 2, 2, 2, 2, 1])
  expect(service.report(1).balance).toBe('0.11')
  const input = draft()
  input.items[0]!.unitPrice = '100.03'
  const big = issue(input),
    payments = new PaymentService(connection.db, auth)
  const pay = (bill: typeof big, amount: string) =>
    payments.create(1, {
      requestId: randomUUID(),
      studentId,
      date: '2026-06-15',
      method: 'cash',
      reference: '',
      note: '',
      amount,
      allocations: [{ invoiceId: bill.id, expectedUpdatedAt: bill.updatedAt, amount }],
    })
  pay(bills[0]!, '0.01')
  const partial = pay(big, '33.01')
  service.saveDraft(1, { data: draft() })
  expect(service.report(1)).toMatchObject({
    invoiceCount: 12,
    billed: '100.14',
    paid: '33.02',
    balance: '67.12',
    aging: [
      { id: '0', count: 2, balance: '67.03' },
      { balance: '0.02' },
      { balance: '0.02' },
      { balance: '0.02' },
      { balance: '0.02' },
      { balance: '0.01' },
    ],
  })
  payments.cancel(1, { id: partial.id, expectedUpdatedAt: partial.updatedAt, reason: 'reverse' })
  expect(service.report(1).balance).toBe('100.13')
  const exporter = new ExportService(connection.db, auth),
    exportInput = { kind: 'payments', format: 'csv', search: '', includeHistory: false } as const
  expect(exporter.prepare(1, exportInput).table.rows).toHaveLength(1)
  const historical = exporter.prepare(1, { ...exportInput, includeHistory: true }).table
  expect(historical.rows).toHaveLength(2)
  expect(
    historical.rows.find((r) => r[0] === partial.id)?.[historical.columns.indexOf('allocatedTHB')],
  ).toBe('33.01')
  const filtered = exporter.prepare(1, {
    ...exportInput,
    kind: 'invoices',
    from: '2026-06-01',
    to: '2026-06-01',
  }).table
  expect(filtered.rows).toHaveLength(1)
  expect(filtered.rows[0]?.[filtered.columns.indexOf('balanceTHB')]).toBe('100.03')
  service.cancel(1, {
    id: big.id,
    expectedUpdatedAt: service.get(1, big.id).updatedAt,
    reason: 'cancel',
  })
  expect(service.report(1)).toMatchObject({
    invoiceCount: 11,
    billed: '0.11',
    paid: '0.01',
    balance: '0.10',
  })
  const before = service.report(1),
    foreign = randomUUID(),
    schoolRow = connection.db.select().from(school).get()!,
    invoiceRow = connection.db.select().from(invoice).get()!
  connection.db
    .insert(school)
    .values({ ...schoolRow, id: foreign, code: 'FOREIGN' })
    .run()
  connection.db
    .insert(invoice)
    .values({ ...invoiceRow, id: randomUUID(), schoolId: foreign, requestId: randomUUID() })
    .run()
  expect(service.report(1)).toEqual(before)
  expect(exporter.prepare(1, { ...exportInput, kind: 'invoices' }).table.rows).toHaveLength(11)
  const invoices = exporter.prepare(1, {
    ...exportInput,
    kind: 'invoices',
    includeHistory: true,
  }).table
  expect(invoices.rows).toHaveLength(12)
  expect(invoices.rows.find((r) => r[0] === big.id)?.[invoices.columns.indexOf('balanceTHB')]).toBe(
    '0.00',
  )
  vi.setSystemTime(new Date('2026-06-15T17:00:00Z'))
  await auth.login(1, setupInput.admin)
  expect(service.report(1).date).toBe('2026-06-16')
  expect(service.report(1).aging.map((r) => r.count)).toEqual([0, 2, 2, 2, 2, 2])
})
it('keeps aggregate satang precise beyond the JavaScript safe-integer ceiling', () => {
  const spy = vi.spyOn(connection.db, 'all').mockReturnValueOnce([
    {
      bucket: 0,
      count: 90073,
      outstanding: 90073,
      billed: '9007199254740993',
      paid: '1',
      balance: '9007199254740992',
    },
  ])
  expect(service.report(1)).toMatchObject({
    billed: '90071992547409.93',
    paid: '0.01',
    balance: '90071992547409.92',
    aging: [
      { balance: '90071992547409.92' },
      { balance: '0.00' },
      { balance: '0.00' },
      { balance: '0.00' },
      { balance: '0.00' },
      { balance: '0.00' },
    ],
  })
  spy.mockRestore()
})
it('rounds lines half-up before summing, validates discounts and caps, and permits waived invoices', () => {
  const input = draft()
  input.items = [
    { ...input.items[0]!, quantity: '0.5', unitPrice: '0.01' },
    { ...input.items[0]!, quantity: '0.5', unitPrice: '0.01' },
  ]
  input.discount = '0.01'
  expect(service.preview(1, input).snapshot).toMatchObject({
    subtotal: '0.02',
    discount: '0.01',
    total: '0.01',
  })
  expect(issue(input).items.map((row) => row.amount)).toEqual(['0.01', '0.01'])
  expect(() => invoiceAmounts(input.items, '0.03')).toThrow('ส่วนลด')
  expect(() =>
    service.preview(1, {
      ...draft(),
      items: [{ ...input.items[0]!, quantity: '2', unitPrice: '999999999.99' }],
    }),
  ).toThrow('999,999,999.99')
  expect(issue({ ...draft(), discount: '1000' }).total).toBe('0.00')
  expect(service.report(1)).toMatchObject({
    invoiceCount: 2,
    billed: '0.01',
    balance: '0.01',
    aging: [
      { count: 1, balance: '0.01' },
      { count: 0 },
      { count: 0 },
      { count: 0 },
      { count: 0 },
      { count: 0 },
    ],
  })
})
it('allocates numbers atomically and retries the same request without duplicating or resurrecting invoices', () => {
  const input = draft(),
    first = issue(input)
  expect(first.number).toBe('INV-2026-000001')
  expect(
    issue({
      ...input,
      discount: '0.00',
      items: input.items.map((row) => ({ ...row, quantity: '1.000', unitPrice: '1000.00' })),
    }).id,
  ).toBe(first.id)
  expect(() => issue({ ...input, note: 'different' })).toThrow('คำขอนี้')
  const cancelled = service.cancel(1, {
    id: first.id,
    expectedUpdatedAt: first.updatedAt,
    reason: 'ออกผิด',
  })
  expect(service.issue(1, { ...input, fingerprint: '0'.repeat(64) })).toEqual(cancelled)
  expect(issue().number).toBe('INV-2026-000002')
  expect(issue({ ...draft(), issueDate: '2025-12-31', dueDate: '2026-01-01' }).number).toBe(
    'INV-2025-000001',
  )
  expect(service.list(1, query).total).toBe(3)
})
it('freezes invoice labels and amounts and rejects stale previews after dependency changes', () => {
  const input = draft(),
    preview = service.preview(1, input)
  const changed = service.saveFee(1, {
    id: fee.id,
    expectedUpdatedAt: fee.updatedAt,
    code: fee.code,
    name: 'ชื่อใหม่',
    defaultAmount: '2000',
    active: true,
  })
  expect(() => service.issue(1, { ...input, fingerprint: preview.fingerprint })).toThrow(
    'ตรวจสอบยอดใหม่',
  )
  const issued = issue(input)
  service.saveFee(1, {
    id: fee.id,
    expectedUpdatedAt: changed.updatedAt,
    code: fee.code,
    name: 'ปิดแล้ว',
    defaultAmount: '3000',
    active: false,
  })
  connection.db
    .update(student)
    .set({ firstName: 'เปลี่ยนชื่อ' })
    .where(eq(student.id, studentId))
    .run()
  connection.db.update(school).set({ nameTh: 'โรงเรียนเปลี่ยนชื่อ' }).run()
  expect(service.get(1, issued.id)).toEqual(issued)
  expect(() => service.preview(1, draft())).toThrow('ปิดใช้งาน')
})
it('rejects malformed decimals, future dates, inverted dates, extra state and empty lines', () => {
  const input = draft()
  for (const bad of ['-1', '1e2', '1,000', '1000000000', '0.001'])
    expect(invoiceDraftSchema.safeParse({ ...input, discount: bad }).success).toBe(false)
  for (const quantity of ['0', '0.0001', '-1', '1e2'])
    expect(
      invoiceDraftSchema.safeParse({ ...input, items: [{ ...input.items[0]!, quantity }] }).success,
    ).toBe(false)
  expect(() =>
    service.preview(1, { ...input, issueDate: '2026-07-01', dueDate: '2026-07-02' }),
  ).toThrow('ล่วงหน้า')
  expect(invoiceDraftSchema.safeParse({ ...input, dueDate: '2026-05-01' }).success).toBe(false)
  expect(invoiceDraftSchema.safeParse({ ...input, status: 'paid' }).success).toBe(false)
  expect(() => service.preview(1, { ...input, items: [] })).toThrow()
})
it('rolls back the counter, invoice, lines, fees and cancellation when audit insertion fails', () => {
  const input = draft(),
    fingerprint = service.preview(1, input).fingerprint
  connection.sqlite.exec(
    "CREATE TRIGGER reject_billing_audit BEFORE INSERT ON audit_log BEGIN SELECT RAISE(ABORT,'reject'); END",
  )
  expect(() => service.issue(1, { ...input, fingerprint })).toThrow()
  expect(connection.db.select().from(invoice).all()).toHaveLength(0)
  expect(connection.db.select().from(invoiceItem).all()).toHaveLength(0)
  expect(connection.db.select().from(invoiceNumberCounter).all()).toHaveLength(0)
  expect(() =>
    service.saveFee(1, { code: 'FAIL', name: 'rollback', defaultAmount: '1', active: true }),
  ).toThrow()
  expect(service.fees(1, query).total).toBe(1)
  connection.sqlite.exec('DROP TRIGGER reject_billing_audit')
  const result = service.issue(1, { ...input, fingerprint })
  expect(result.number).toBe('INV-2026-000001')
  connection.sqlite.exec(
    "CREATE TRIGGER reject_billing_audit BEFORE INSERT ON audit_log BEGIN SELECT RAISE(ABORT,'reject'); END",
  )
  expect(() =>
    service.cancel(1, { id: result.id, expectedUpdatedAt: result.updatedAt, reason: 'rollback' }),
  ).toThrow()
  expect(service.get(1, result.id)).toEqual(result)
})
it('paginates scoped lookups, preserves fee versions and requires cancellation reasons and fresh versions', () => {
  service.saveFee(1, { code: 'BOOK%_!', name: 'หนังสือ', defaultAmount: '1', active: true })
  expect(service.fees(1, { ...query, search: '%_!' }).total).toBe(1)
  expect(service.fees(1, { ...query, pageSize: 1 }).items).toHaveLength(1)
  expect(Object.keys(service.students(1, query).items[0]!).sort()).toEqual(['id', 'label'])
  service.saveFee(1, {
    id: fee.id,
    expectedUpdatedAt: fee.updatedAt,
    code: fee.code,
    name: fee.name,
    defaultAmount: '10',
    active: true,
  })
  expect(() =>
    service.saveFee(1, {
      id: fee.id,
      expectedUpdatedAt: fee.updatedAt,
      code: fee.code,
      name: fee.name,
      defaultAmount: '20',
      active: true,
    }),
  ).toThrow('ข้อมูลถูกเปลี่ยน')
  const result = issue()
  expect(() =>
    service.cancel(1, { id: result.id, expectedUpdatedAt: result.updatedAt, reason: '' }),
  ).toThrow()
  expect(() =>
    service.cancel(1, {
      id: result.id,
      expectedUpdatedAt: '2020-01-01T00:00:00.000Z',
      reason: 'stale',
    }),
  ).toThrow('ข้อมูลถูกเปลี่ยน')
  service.cancel(1, { id: result.id, expectedUpdatedAt: result.updatedAt, reason: 'ยกเลิก' })
  expect(service.list(1, { ...query, status: 'cancelled' }).total).toBe(1)
  expect(() =>
    service.cancel(1, { id: result.id, expectedUpdatedAt: result.updatedAt, reason: 'again' }),
  ).toThrow('ยกเลิกแล้ว')
})
it('denies anonymous and assigned-only billing access and does not turn read permission into writes', async () => {
  const result = issue(),
    roles = new RoleService(connection.db, auth)
  for (const [code, grants] of [
    ['reader', [{ code: 'billing.read' as const, scope: 'school' as const }]],
    [
      'assigned',
      [
        { code: 'billing.read' as const, scope: 'assigned' as const },
        { code: 'billing.manage' as const, scope: 'assigned' as const },
      ],
    ],
  ] as const) {
    roles.save(1, { code: `billing_${code}`, name: code, grants: [...grants] })
    await new UserService(connection.db, auth).create(1, {
      username: `billing.${code}`,
      password: 'billing test password',
      email: '',
      roleIds: [roles.list(1).find((row) => row.code === `billing_${code}`)!.id],
    })
  }
  await auth.login(2, { username: 'billing.reader', password: 'billing test password' })
  expect(service.get(2, result.id).id).toBe(result.id)
  expect(service.report(2)).toEqual(service.report(1))
  expect(() => service.report(99)).toThrow()
  expect(() =>
    service.cancel(2, { id: result.id, expectedUpdatedAt: result.updatedAt, reason: 'denied' }),
  ).toThrow()
  expect(() => service.preview(2, draft())).toThrow()
  await auth.login(3, { username: 'billing.assigned', password: 'billing test password' })
  expect(() => service.list(3, query)).toThrow()
  expect(() => service.report(3)).toThrow()
  expect(() => service.preview(3, draft())).toThrow()
  expect(() => service.get(99, result.id)).toThrow()
  expect(() => service.students(99, query)).toThrow()
  const payments = new PaymentService(connection.db, auth),
    input: PaymentCreateInput = {
      requestId: randomUUID(),
      studentId,
      date: '2026-06-15',
      method: 'cash',
      reference: '',
      note: '',
      amount: '100',
      allocations: [{ invoiceId: result.id, expectedUpdatedAt: result.updatedAt, amount: '100' }],
    },
    posted = payments.create(1, input)
  expect(payments.get(2, posted.id)).toEqual(posted)
  expect(() => payments.create(2, input)).toThrow()
  expect(() =>
    payments.cancel(2, { id: posted.id, expectedUpdatedAt: posted.updatedAt, reason: 'denied' }),
  ).toThrow()
  expect(() => payments.list(3, query)).toThrow()
  expect(() => payments.get(3, posted.id)).toThrow()
  expect(() => payments.create(3, input)).toThrow()
  expect(() => payments.get(99, posted.id)).toThrow()
  const saved = service.saveDraft(1, { data: draft() })
  expect(service.getDraft(2, saved.id)).toEqual(saved)
  expect(() =>
    service.saveDraft(2, { data: saved.data, expectedUpdatedAt: saved.updatedAt }),
  ).toThrow()
  expect(() =>
    service.cancelDraft(2, { id: saved.id, expectedUpdatedAt: saved.updatedAt, reason: 'denied' }),
  ).toThrow()
  expect(() => service.drafts(3, query)).toThrow()
  expect(() => service.getDraft(3, saved.id)).toThrow()
  expect(() => service.saveDraft(3, { data: draft() })).toThrow()
  expect(() => service.getDraft(99, saved.id)).toThrow()
})
it('seeds invoices and fee types atomically through validated services', () => {
  const students = new StudentService(connection.db, auth)
  for (let index = 2; index <= 30; index++)
    students.save(1, {
      data: { ...billingStudent, studentCode: `BILL-${String(index).padStart(3, '0')}` },
      guardians: [],
    })
  connection.sqlite.exec(
    "CREATE TRIGGER reject_invoice_seed BEFORE INSERT ON audit_log WHEN NEW.action='invoice.issue' BEGIN SELECT RAISE(ABORT,'reject'); END",
  )
  expect(() => connection.db.transaction(() => seedInvoices(service, 1))).toThrow()
  expect(service.fees(1, query).total).toBe(1)
  expect(service.list(1, query).total).toBe(0)
  connection.sqlite.exec('DROP TRIGGER reject_invoice_seed')
  expect(connection.db.transaction(() => seedInvoices(service, 1))).toEqual({
    invoices: 30,
    cancelledInvoices: 3,
    drafts: 3,
    cancelledDrafts: 1,
  })
  expect(service.list(1, { ...query, status: 'cancelled' }).total).toBe(3)
  expect(service.drafts(1, { ...query, status: 'draft' }).total).toBe(2)
  expect(service.drafts(1, { ...query, status: 'cancelled' }).total).toBe(1)
  expect(service.list(1, { ...query, studentId }).items[0]!.total).toBe('3600.00')
  const payments = new PaymentService(connection.db, auth)
  connection.sqlite.exec(
    "CREATE TRIGGER reject_payment_seed BEFORE INSERT ON audit_log WHEN NEW.action='payment.create' BEGIN SELECT RAISE(ABORT,'reject'); END",
  )
  expect(() => connection.db.transaction(() => seedPayments(service, payments, 1))).toThrow()
  expect(payments.list(1, query).total).toBe(0)
  expect(service.list(1, { ...query, outstanding: true }).total).toBe(27)
  connection.sqlite.exec('DROP TRIGGER reject_payment_seed')
  expect(connection.db.transaction(() => seedPayments(service, payments, 1))).toEqual({
    receipts: 18,
    cancelledPayments: 3,
  })
  expect(payments.list(1, { ...query, status: 'posted' }).total).toBe(15)
  expect(service.list(1, { ...query, outstanding: true }).total).toBe(21)
  expect(connection.sqlite.pragma('integrity_check', { simple: true })).toBe('ok')
})
it('allocates partial and multi-invoice payments exactly, blocks invoice cancellation and reverses balances', () => {
  const payments = new PaymentService(connection.db, auth),
    first = issue(),
    second = issue()
  const input: PaymentCreateInput = {
    requestId: randomUUID(),
    studentId,
    date: '2026-06-15',
    method: 'cash',
    reference: '',
    note: '',
    amount: '1234.56',
    allocations: [
      { invoiceId: first.id, expectedUpdatedAt: first.updatedAt, amount: '1000' },
      { invoiceId: second.id, expectedUpdatedAt: second.updatedAt, amount: '234.56' },
    ],
  }
  const posted = payments.create(1, input)
  expect(posted.number).toBe('RCPT-2026-000001')
  expect(payments.create(1, input)).toEqual(posted)
  expect(service.get(1, first.id)).toMatchObject({ paid: '1000.00', balance: '0.00' })
  expect(service.get(1, second.id)).toMatchObject({ paid: '234.56', balance: '765.44' })
  expect(service.list(1, { ...query, outstanding: true }).total).toBe(1)
  const fresh = service.get(1, first.id)
  expect(() =>
    service.cancel(1, { id: fresh.id, expectedUpdatedAt: fresh.updatedAt, reason: 'blocked' }),
  ).toThrow('ยกเลิกการรับชำระ')
  const cancelled = payments.cancel(1, {
    id: posted.id,
    expectedUpdatedAt: posted.updatedAt,
    reason: 'แก้การรับเงิน',
  })
  expect(cancelled.allocations).toEqual(posted.allocations)
  expect(payments.create(1, input)).toEqual(cancelled)
  expect(service.get(1, second.id)).toMatchObject({ paid: '0.00', balance: '1000.00' })
  expect(service.list(1, { ...query, outstanding: true }).total).toBe(2)
  const reverted = service.get(1, first.id)
  service.cancel(1, { id: reverted.id, expectedUpdatedAt: reverted.updatedAt, reason: 'corrected' })
  expect(service.get(1, first.id).balance).toBe('0.00')
})
it('rejects overpayment, mixed students, stale versions, wrong sums, dates and duplicate allocations', () => {
  const payments = new PaymentService(connection.db, auth),
    bill = issue(),
    input: PaymentCreateInput = {
      requestId: randomUUID(),
      studentId,
      date: '2026-06-15',
      method: 'cash',
      reference: '',
      note: '',
      amount: '1',
      allocations: [{ invoiceId: bill.id, expectedUpdatedAt: bill.updatedAt, amount: '1' }],
    }
  expect(() => payments.create(1, { ...input, amount: '2' })).toThrow('ยอดจัดสรร')
  expect(() =>
    payments.create(1, {
      ...input,
      amount: '1000.01',
      allocations: [{ ...input.allocations[0]!, amount: '1000.01' }],
    }),
  ).toThrow('เกินยอด')
  const other = new StudentService(connection.db, auth).save(1, {
    data: { ...billingStudent, studentCode: 'OTHER' },
    guardians: [],
  })
  expect(() => payments.create(1, { ...input, studentId: other.id })).toThrow('คนเดียวกัน')
  expect(() => payments.create(1, { ...input, date: '2026-05-31' })).toThrow('วันออก')
  expect(() => payments.create(1, { ...input, date: '2026-06-16' })).toThrow('ล่วงหน้า')
  expect(paymentCreateSchema.safeParse({ ...input, method: 'transfer' }).success).toBe(false)
  expect(
    paymentCreateSchema.safeParse({
      ...input,
      allocations: [...input.allocations, ...input.allocations],
    }).success,
  ).toBe(false)
  payments.create(1, input)
  expect(() => payments.create(1, { ...input, requestId: randomUUID() })).toThrow('ถูกเปลี่ยน')
  expect(() => payments.create(1, { ...input, note: 'changed' })).toThrow('คำขอนี้')
  expect(service.get(1, bill.id).balance).toBe('999.00')
})
it('rolls back payment numbers, allocations and invoice versions on audit failure', () => {
  const payments = new PaymentService(connection.db, auth),
    bill = issue(),
    input: PaymentCreateInput = {
      requestId: randomUUID(),
      studentId,
      date: '2026-06-15',
      method: 'cash',
      reference: '',
      note: '',
      amount: '100',
      allocations: [{ invoiceId: bill.id, expectedUpdatedAt: bill.updatedAt, amount: '100' }],
    }
  connection.sqlite.exec(
    "CREATE TRIGGER reject_payment_audit BEFORE INSERT ON audit_log BEGIN SELECT RAISE(ABORT,'reject'); END",
  )
  expect(() => payments.create(1, input)).toThrow()
  expect(service.get(1, bill.id)).toEqual(bill)
  expect(connection.db.select().from(payment).all()).toHaveLength(0)
  expect(connection.db.select().from(paymentAllocation).all()).toHaveLength(0)
  expect(connection.db.select().from(paymentNumberCounter).all()).toHaveLength(0)
  connection.sqlite.exec('DROP TRIGGER reject_payment_audit')
  const posted = payments.create(1, input),
    paid = service.get(1, bill.id)
  connection.sqlite.exec(
    "CREATE TRIGGER reject_payment_audit BEFORE INSERT ON audit_log BEGIN SELECT RAISE(ABORT,'reject'); END",
  )
  expect(() =>
    payments.cancel(1, { id: posted.id, expectedUpdatedAt: posted.updatedAt, reason: 'rollback' }),
  ).toThrow()
  expect(payments.get(1, posted.id)).toEqual(posted)
  expect(service.get(1, bill.id)).toEqual(paid)
  expect(() => payments.get(99, posted.id)).toThrow()
  expect(() => payments.create(99, input)).toThrow()
})
it('rejects foreign-school students, fees and invoices without leaking them in lists', () => {
  const existing = issue(),
    otherSchool = randomUUID(),
    otherStudent = randomUUID(),
    otherFee = randomUUID(),
    otherInvoice = randomUUID()
  connection.db
    .insert(school)
    .values({ ...connection.db.select().from(school).get()!, id: otherSchool, code: 'FOREIGN' })
    .run()
  connection.db
    .insert(student)
    .values({
      ...connection.db.select().from(student).get()!,
      id: otherStudent,
      schoolId: otherSchool,
    })
    .run()
  connection.db
    .insert(feeType)
    .values({ ...connection.db.select().from(feeType).get()!, id: otherFee, schoolId: otherSchool })
    .run()
  connection.db
    .insert(invoice)
    .values({
      ...connection.db.select().from(invoice).get()!,
      id: otherInvoice,
      schoolId: otherSchool,
      studentId: otherStudent,
    })
    .run()
  expect(service.students(1, query).total).toBe(1)
  expect(service.fees(1, query).total).toBe(1)
  expect(service.list(1, query).total).toBe(1)
  expect(() => service.preview(1, { ...draft(), studentId: otherStudent })).toThrow('ไม่พบนักเรียน')
  expect(() =>
    service.preview(1, { ...draft(), items: [{ ...draft().items[0]!, feeTypeId: otherFee }] }),
  ).toThrow('ไม่พบประเภท')
  expect(() => service.get(1, otherInvoice)).toThrow('ไม่พบ')
  expect(() =>
    service.cancel(1, {
      id: otherInvoice,
      expectedUpdatedAt: existing.updatedAt,
      reason: 'denied',
    }),
  ).toThrow('ไม่พบ')
  const payments = new PaymentService(connection.db, auth),
    input: PaymentCreateInput = {
      requestId: randomUUID(),
      studentId,
      date: '2026-06-15',
      method: 'cash',
      reference: '',
      note: '',
      amount: '100',
      allocations: [
        { invoiceId: existing.id, expectedUpdatedAt: existing.updatedAt, amount: '100' },
      ],
    }
  expect(() => payments.create(1, { ...input, studentId: otherStudent })).toThrow('ไม่พบนักเรียน')
  expect(() =>
    payments.create(1, {
      ...input,
      allocations: [{ ...input.allocations[0]!, invoiceId: otherInvoice }],
    }),
  ).toThrow('ไม่พบใบแจ้งหนี้')
  const posted = payments.create(1, input),
    foreignPayment = randomUUID()
  connection.db
    .insert(payment)
    .values({
      ...connection.db.select().from(payment).get()!,
      id: foreignPayment,
      schoolId: otherSchool,
      studentId: otherStudent,
    })
    .run()
  expect(payments.list(1, query).total).toBe(1)
  expect(payments.list(1, { ...query, studentId: otherStudent }).total).toBe(0)
  expect(() => payments.get(1, foreignPayment)).toThrow('ไม่พบ')
  expect(() =>
    payments.cancel(1, {
      id: foreignPayment,
      expectedUpdatedAt: posted.updatedAt,
      reason: 'denied',
    }),
  ).toThrow('ไม่พบ')
  const saved = service.saveDraft(1, { data: draft() }),
    foreignDraft = randomUUID()
  connection.db
    .insert(invoiceDraft)
    .values({
      ...connection.db.select().from(invoiceDraft).get()!,
      id: foreignDraft,
      schoolId: otherSchool,
      studentId: otherStudent,
      data: { ...saved.data, requestId: foreignDraft, studentId: otherStudent },
    })
    .run()
  expect(service.drafts(1, query).total).toBe(1)
  expect(() => service.getDraft(1, foreignDraft)).toThrow('ไม่พบ')
  expect(() =>
    service.saveDraft(1, {
      data: { ...saved.data, requestId: foreignDraft },
      expectedUpdatedAt: saved.updatedAt,
    }),
  ).toThrow('ไม่พบ')
  expect(() =>
    service.cancelDraft(1, {
      id: foreignDraft,
      expectedUpdatedAt: saved.updatedAt,
      reason: 'denied',
    }),
  ).toThrow('ไม่พบ')
  expect(() => service.saveDraft(1, { data: { ...draft(), studentId: otherStudent } })).toThrow(
    'ไม่พบ',
  )
  expect(() =>
    service.saveDraft(1, {
      data: { ...draft(), items: [{ ...draft().items[0]!, feeTypeId: otherFee }] },
    }),
  ).toThrow('ไม่พบ')
  expect(connection.sqlite.pragma('foreign_key_check')).toEqual([])
})
it('keeps satang exact at the money ceiling and preserves receipt snapshots after student edits', () => {
  const payments = new PaymentService(connection.db, auth),
    bill = issue({ ...draft(), items: [{ ...draft().items[0]!, unitPrice: '999999999.99' }] })
  const first = payments.create(1, {
    requestId: randomUUID(),
    studentId,
    date: '2026-06-15',
    method: 'cash',
    reference: '',
    note: '',
    amount: '999999999.98',
    allocations: [
      { invoiceId: bill.id, expectedUpdatedAt: bill.updatedAt, amount: '999999999.98' },
    ],
  })
  const last = service.get(1, bill.id)
  expect(last.balance).toBe('0.01')
  payments.create(1, {
    requestId: randomUUID(),
    studentId,
    date: '2026-06-15',
    method: 'cash',
    reference: '',
    note: '',
    amount: '0.01',
    allocations: [{ invoiceId: bill.id, expectedUpdatedAt: last.updatedAt, amount: '0.01' }],
  })
  expect(service.get(1, bill.id)).toMatchObject({ paid: '999999999.99', balance: '0.00' })
  connection.db
    .update(student)
    .set({ firstName: 'new name' })
    .where(eq(student.id, studentId))
    .run()
  expect(payments.get(1, first.id)).toEqual(first)
  expect(() =>
    payments.cancel(1, {
      id: first.id,
      expectedUpdatedAt: '2020-01-01T00:00:00Z',
      reason: 'stale',
    }),
  ).toThrow('ถูกเปลี่ยน')
  expect(
    paymentCreateSchema.safeParse({
      requestId: randomUUID(),
      studentId,
      date: '2026-06-15',
      method: 'cash',
      reference: '',
      note: '',
      amount: '0',
      allocations: [{ invoiceId: bill.id, expectedUpdatedAt: last.updatedAt, amount: '0' }],
    }).success,
  ).toBe(false)
})

it('saves unnumbered drafts, rejects stale or unsaved issuance and links exactly one immutable invoice', () => {
  connection.db
    .update(student)
    .set({ firstName: 'A "B" %_!' })
    .where(eq(student.id, studentId))
    .run()
  const data = draft(),
    saved = service.saveDraft(1, { data })
  expect(service.drafts(1, query).total).toBe(1)
  expect(service.drafts(1, { ...query, search: '"B" %_!' }).total).toBe(1)
  expect(service.drafts(1, { ...query, search: 'missing' }).total).toBe(0)
  expect(service.list(1, query).total).toBe(0)
  expect(connection.db.select().from(invoiceNumberCounter).all()).toHaveLength(0)
  expect(() => service.saveDraft(1, { data })).toThrow('ถูกเปลี่ยน')
  const updated = service.saveDraft(1, {
    data: { ...data, note: 'revised' },
    expectedUpdatedAt: saved.updatedAt,
  })
  expect(updated.updatedAt > saved.updatedAt).toBe(true)
  const preview = service.preview(1, updated.data),
    input = {
      ...updated.data,
      fingerprint: preview.fingerprint,
      expectedDraftUpdatedAt: updated.updatedAt,
    }
  expect(() => service.issue(1, { ...input, expectedDraftUpdatedAt: undefined })).toThrow(
    'ถูกเปลี่ยน',
  )
  expect(() => service.issue(1, { ...input, expectedDraftUpdatedAt: saved.updatedAt })).toThrow(
    'ถูกเปลี่ยน',
  )
  expect(() => service.issue(1, { ...input, note: 'not saved' })).toThrow('บันทึกการแก้ไข')
  const issued = service.issue(1, input)
  expect(issued.number).toBe('INV-2026-000001')
  expect(service.issue(1, input)).toEqual(issued)
  expect(service.getDraft(1, saved.id)).toMatchObject({
    status: 'issued',
    invoiceId: issued.id,
    data: updated.data,
  })
  expect(() =>
    service.saveDraft(1, {
      data: updated.data,
      expectedUpdatedAt: service.getDraft(1, saved.id).updatedAt,
    }),
  ).toThrow('ออกเอกสาร')
  expect(() =>
    service.cancelDraft(1, {
      id: saved.id,
      expectedUpdatedAt: updated.updatedAt,
      reason: 'denied',
    }),
  ).toThrow('ออกเอกสาร')
  service.cancel(1, {
    id: issued.id,
    expectedUpdatedAt: issued.updatedAt,
    reason: 'wrong document',
  })
  expect(service.issue(1, input).status).toBe('cancelled')
  expect(service.drafts(1, { ...query, status: 'draft' }).total).toBe(0)
})
it('validates draft references and totals, permits planning future dates and preserves cancelled drafts', () => {
  const data = { ...draft(), issueDate: '2027-01-01', dueDate: '2027-01-31' },
    saved = service.saveDraft(1, { data })
  expect(() => service.preview(1, data)).toThrow('ล่วงหน้า')
  expect(() =>
    service.issue(1, {
      ...data,
      expectedDraftUpdatedAt: saved.updatedAt,
      fingerprint: '0'.repeat(64),
    }),
  ).toThrow('ล่วงหน้า')
  expect(() => service.saveDraft(1, { data: { ...draft(), discount: '1001' } })).toThrow('ส่วนลด')
  expect(() => service.saveDraft(1, { data: { ...draft(), studentId: randomUUID() } })).toThrow(
    'ไม่พบ',
  )
  expect(() => service.saveDraft(1, { data: { ...draft(), items: [] } })).toThrow()
  expect(() =>
    service.saveDraft(1, {
      data: { ...draft(), requestId: '00000000-0000-1000-8000-000000000001' },
    }),
  ).toThrow()
  const current = service.saveDraft(1, { data: draft() })
  service.saveFee(1, {
    id: fee.id,
    expectedUpdatedAt: fee.updatedAt,
    code: fee.code,
    name: fee.name,
    defaultAmount: fee.defaultAmount,
    active: false,
  })
  expect(() =>
    service.issue(1, {
      ...current.data,
      expectedDraftUpdatedAt: current.updatedAt,
      fingerprint: '0'.repeat(64),
    }),
  ).toThrow('ปิดใช้งาน')
  expect(() =>
    service.cancelDraft(1, {
      id: current.id,
      expectedUpdatedAt: '2020-01-01T00:00:00Z',
      reason: 'stale',
    }),
  ).toThrow('ถูกเปลี่ยน')
  const cancelled = service.cancelDraft(1, {
    id: saved.id,
    expectedUpdatedAt: saved.updatedAt,
    reason: 'เปลี่ยนแผน',
  })
  expect(cancelled.data).toEqual(saved.data)
  expect(service.getDraft(1, saved.id)).toEqual(cancelled)
  expect(() =>
    service.issue(1, {
      ...data,
      expectedDraftUpdatedAt: cancelled.updatedAt,
      fingerprint: '0'.repeat(64),
    }),
  ).toThrow('ยกเลิก')
  expect(() => service.saveDraft(1, { data, expectedUpdatedAt: cancelled.updatedAt })).toThrow(
    'ยกเลิก',
  )
  expect(service.list(1, query).total).toBe(0)
})
it('rolls draft writes, issuance links and invoice numbering back when any audit fails', () => {
  const saved = service.saveDraft(1, { data: draft() }),
    preview = service.preview(1, saved.data)
  connection.sqlite.exec(
    "CREATE TRIGGER reject_draft_audit BEFORE INSERT ON audit_log BEGIN SELECT RAISE(ABORT,'reject'); END",
  )
  expect(() => service.saveDraft(1, { data: draft() })).toThrow()
  expect(() =>
    service.saveDraft(1, {
      data: { ...saved.data, note: 'rollback' },
      expectedUpdatedAt: saved.updatedAt,
    }),
  ).toThrow()
  expect(() =>
    service.cancelDraft(1, {
      id: saved.id,
      expectedUpdatedAt: saved.updatedAt,
      reason: 'rollback',
    }),
  ).toThrow()
  expect(() =>
    service.issue(1, {
      ...saved.data,
      fingerprint: preview.fingerprint,
      expectedDraftUpdatedAt: saved.updatedAt,
    }),
  ).toThrow()
  expect(service.getDraft(1, saved.id)).toEqual(saved)
  connection.sqlite.exec('DROP TRIGGER reject_draft_audit')
  connection.sqlite.exec(
    "CREATE TRIGGER reject_draft_issue BEFORE INSERT ON audit_log WHEN NEW.action='invoice.issue' BEGIN SELECT RAISE(ABORT,'reject'); END",
  )
  expect(() =>
    service.issue(1, {
      ...saved.data,
      fingerprint: preview.fingerprint,
      expectedDraftUpdatedAt: saved.updatedAt,
    }),
  ).toThrow()
  expect(service.getDraft(1, saved.id)).toEqual(saved)
  expect(service.list(1, query).total).toBe(0)
  expect(connection.db.select().from(invoiceNumberCounter).all()).toHaveLength(0)
  expect(service.drafts(1, query).total).toBe(1)
})
