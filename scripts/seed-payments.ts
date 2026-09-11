import { randomUUID } from 'node:crypto'
import type { BillingService } from '../src/main/services/billing.service'
import type { PaymentService } from '../src/main/services/payment.service'
import { schoolDate } from '../src/main/services/enrollment-rules'
export function seedPayments(billing: BillingService, payments: PaymentService, sender: number) {
  const invoices = billing.list(sender, {
    page: 1,
    pageSize: 100,
    search: '',
    outstanding: true,
  }).items
  let receipts = 0,
    cancelledPayments = 0
  for (const [index, invoice] of invoices.entries()) {
    if (index % 3 === 2) continue
    const amount = index % 3 === 0 ? invoice.balance : '500.00'
    const result = payments.create(sender, {
      requestId: randomUUID(),
      studentId: invoice.studentId,
      date: schoolDate(),
      method: 'cash',
      reference: '',
      note: 'ข้อมูลสาธิต ไม่ใช่การรับเงินจริง',
      amount,
      allocations: [{ invoiceId: invoice.id, expectedUpdatedAt: invoice.updatedAt, amount }],
    })
    receipts++
    if (index % 9 === 0) {
      payments.cancel(sender, {
        id: result.id,
        expectedUpdatedAt: result.updatedAt,
        reason: 'ตัวอย่างการกลับรายการรับชำระ',
      })
      cancelledPayments++
    }
  }
  return { receipts, cancelledPayments }
}
