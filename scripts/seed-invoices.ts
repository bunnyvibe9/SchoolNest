import { randomUUID } from 'node:crypto'
import type { BillingService } from '../src/main/services/billing.service'
import { schoolDate } from '../src/main/services/enrollment-rules'
export function seedInvoices(billing: BillingService, sender: number) {
  const tuition = billing.saveFee(sender, {
      code: 'DEMO-TUITION',
      name: 'ค่าเล่าเรียน (สาธิต)',
      defaultAmount: '3500.00',
      active: true,
    }),
    books = billing.saveFee(sender, {
      code: 'DEMO-BOOKS',
      name: 'ค่าหนังสือ (สาธิต)',
      defaultAmount: '500.00',
      active: true,
    })
  const pupils = billing.students(sender, { page: 1, pageSize: 100, search: '' }).items,
    issueDate = schoolDate(),
    due = new Date(`${issueDate}T00:00:00Z`)
  due.setUTCDate(due.getUTCDate() + 30)
  let cancelledInvoices = 0,
    drafts = 0,
    cancelledDrafts = 0
  for (const [index, pupil] of pupils.entries()) {
    const input = {
      requestId: randomUUID(),
      studentId: pupil.id,
      issueDate,
      dueDate: due.toISOString().slice(0, 10),
      note: 'ข้อมูลสาธิต ไม่ใช่เอกสารเรียกเก็บเงินจริง',
      discount: index % 10 === 0 ? '400.00' : '0.00',
      items: [tuition, books].map((fee) => ({
        feeTypeId: fee.id,
        description: 'ข้อมูลสาธิต',
        quantity: '1.000',
        unitPrice: fee.defaultAmount,
      })),
    }
    const preview = billing.preview(sender, input),
      invoice = billing.issue(sender, { ...input, fingerprint: preview.fingerprint })
    if (index % 10 === 0) {
      const saved = billing.saveDraft(sender, {
        data: {
          ...input,
          requestId: randomUUID(),
          issueDate: input.dueDate,
          note: 'ร่างแผนเรียกเก็บครั้งถัดไป (สาธิต)',
        },
      })
      drafts++
      if (index === 10) {
        billing.cancelDraft(sender, {
          id: saved.id,
          expectedUpdatedAt: saved.updatedAt,
          reason: 'ตัวอย่างร่างที่เปลี่ยนแผน',
        })
        cancelledDrafts++
      }
    }
    if (index % 10 === 9) {
      billing.cancel(sender, {
        id: invoice.id,
        expectedUpdatedAt: invoice.updatedAt,
        reason: 'ตัวอย่างเอกสารที่ยกเลิก',
      })
      cancelledInvoices++
    }
  }
  return { invoices: pupils.length, cancelledInvoices, drafts, cancelledDrafts }
}
