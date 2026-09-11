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
  expect(() =>
    service.cancel(2, { id: result.id, expectedUpdatedAt: result.updatedAt, reason: 'denied' }),
  ).toThrow()
  expect(() => service.preview(2, draft())).toThrow()
  await auth.login(3, { username: 'billing.assigned', password: 'billing test password' })
  expect(() => service.list(3, query)).toThrow()
  expect(() => service.preview(3, draft())).toThrow()
  expect(() => service.get(99, result.id)).toThrow()
  expect(() => service.students(99, query)).toThrow()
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
  })
  expect(service.list(1, { ...query, status: 'cancelled' }).total).toBe(3)
  expect(service.list(1, { ...query, studentId }).items[0]!.total).toBe('3600.00')
  expect(connection.sqlite.pragma('integrity_check', { simple: true })).toBe('ok')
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
  expect(connection.sqlite.pragma('foreign_key_check')).toEqual([])
})
