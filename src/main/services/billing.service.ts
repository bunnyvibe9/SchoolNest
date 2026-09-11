import { createHash, randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { SchoolDatabase } from '../database/database'
import type { AuthService } from './auth.service'
import { BillingRepository, invoiceBalance } from '../repositories/billing.repository'
import { InvoiceDraftRepository } from '../repositories/invoice-draft.repository'
import { AuditRepository } from '../repositories/audit.repository'
import { AppError } from '../utils/errors'
import { assertRule } from './academic-rules'
import { schoolDate } from './enrollment-rules'
import { invoiceAmounts } from './invoice-calculation'
import { listSchema, type ListInput } from '../../shared/schemas/user'
import {
  invoiceDraftSaveSchema,
  invoiceDraftListSchema,
  type InvoiceDraftSaveInput,
  type InvoiceDraftListInput,
  feeListSchema,
  feeSaveSchema,
  invoiceDraftSchema,
  invoiceIssueSchema,
  invoiceListSchema,
  invoiceCancelSchema,
  type FeeListInput,
  type FeeSaveInput,
  type InvoiceDraftInput,
  type InvoiceIssueInput,
  type InvoiceListInput,
  type InvoiceCancelInput,
  type InvoiceSnapshot,
  type InvoiceDetails,
} from '../../shared/schemas/billing'
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
function feeItem(row: NonNullable<ReturnType<BillingRepository['fee']>>) {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    defaultAmount: row.defaultAmount.toFixed(2),
    active: row.active,
    updatedAt: row.updatedAt,
  }
}
export class BillingService {
  constructor(
    private readonly db: SchoolDatabase,
    private readonly auth: AuthService,
  ) {}
  report(sender: number) {
    const { user } = this.auth.authorize(sender, 'billing.read')
    return new BillingRepository(this.db).report(user.schoolId, schoolDate())
  }
  fees(sender: number, raw: FeeListInput) {
    const { user } = this.auth.authorize(sender, 'billing.read')
    return new BillingRepository(this.db).fees(user.schoolId, feeListSchema.parse(raw))
  }
  saveFee(sender: number, raw: FeeSaveInput) {
    const { user } = this.auth.authorize(sender, 'billing.manage'),
      input = feeSaveSchema.parse(raw)
    return this.db.transaction(
      (db) => {
        const r = new BillingRepository(db),
          previous = input.id ? r.fee(user.schoolId, input.id) : undefined
        if (input.id && !previous) throw new AppError('NOT_FOUND', 'ไม่พบประเภทค่าธรรมเนียม')
        if (previous)
          assertRule(
            previous.updatedAt === input.expectedUpdatedAt,
            'ข้อมูลถูกเปลี่ยนแล้ว กรุณาโหลดใหม่',
          )
        const id = input.id ?? randomUUID(),
          now = new Date(
            Math.max(Date.now(), previous ? Date.parse(previous.updatedAt) + 1 : 0),
          ).toISOString()
        r.saveFee(user.schoolId, id, input, now)
        const result = feeItem(r.fee(user.schoolId, id)!)
        new AuditRepository(db).append(
          user.id,
          previous ? 'fee.update' : 'fee.create',
          'fee_type',
          id,
          previous ? { ...feeItem(previous) } : null,
          { ...result },
        )
        return result
      },
      { behavior: 'immediate' },
    )
  }
  students(sender: number, raw: ListInput) {
    const { user } = this.auth.authorize(sender, 'billing.manage')
    return new BillingRepository(this.db).students(user.schoolId, listSchema.parse(raw))
  }
  list(sender: number, raw: InvoiceListInput) {
    const { user } = this.auth.authorize(sender, 'billing.read')
    return new BillingRepository(this.db).list(user.schoolId, invoiceListSchema.parse(raw))
  }
  private details(r: BillingRepository, schoolId: string, id: string): InvoiceDetails {
    const row = r.find(schoolId, id)
    if (!row) throw new AppError('NOT_FOUND', 'ไม่พบใบแจ้งหนี้')
    return {
      id: row.id,
      number: row.number,
      studentId: row.studentId,
      studentCode: row.studentCode,
      studentName: row.studentName,
      schoolName: row.schoolName,
      schoolAddress: row.schoolAddress,
      issueDate: row.issueDate,
      dueDate: row.dueDate,
      note: row.note,
      subtotal: row.subtotal.toFixed(2),
      discount: row.discount.toFixed(2),
      total: row.total.toFixed(2),
      ...invoiceBalance(row.total, row.paidCents, row.status),
      items: r.items(id),
      status: row.status,
      reason: row.reason,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }
  }
  get(sender: number, id: string) {
    const { user } = this.auth.authorize(sender, 'billing.read')
    z.uuid().parse(id)
    return this.details(new BillingRepository(this.db), user.schoolId, id)
  }
  private quote(r: BillingRepository, schoolId: string, input: InvoiceDraftInput, saving = false) {
    assertRule(saving || input.issueDate <= schoolDate(), 'วันออกใบแจ้งหนี้ต้องไม่เป็นวันล่วงหน้า')
    const pupil = r.student(schoolId, input.studentId),
      school = r.school(schoolId)
    if (!pupil || !school) throw new AppError('NOT_FOUND', 'ไม่พบนักเรียนในโรงเรียนนี้')
    const totals = invoiceAmounts(input.items, input.discount)
    const snapshot: InvoiceSnapshot = {
      studentId: pupil.id,
      studentCode: pupil.studentCode,
      studentName: `${pupil.firstName} ${pupil.lastName}`,
      schoolName: school.name,
      schoolAddress: school.address ?? '',
      issueDate: input.issueDate,
      dueDate: input.dueDate,
      note: input.note,
      subtotal: totals.subtotal,
      discount: totals.discount,
      total: totals.total,
      items: input.items.map((row, index) => {
        const fee = r.fee(schoolId, row.feeTypeId)
        if (!fee) throw new AppError('NOT_FOUND', 'ไม่พบประเภทค่าธรรมเนียมในโรงเรียนนี้')
        assertRule(fee.active, 'ประเภทค่าธรรมเนียมถูกปิดใช้งาน')
        return {
          ...row,
          feeCode: fee.code,
          feeName: fee.name,
          quantity: Number(row.quantity).toFixed(3),
          unitPrice: Number(row.unitPrice).toFixed(2),
          amount: totals.amounts[index]!,
        }
      }),
    }
    return { snapshot, fingerprint: hash(snapshot) }
  }
  preview(sender: number, raw: InvoiceDraftInput) {
    const { user } = this.auth.authorize(sender, 'billing.manage')
    return this.quote(new BillingRepository(this.db), user.schoolId, invoiceDraftSchema.parse(raw))
  }
  issue(sender: number, raw: InvoiceIssueInput) {
    const { user } = this.auth.authorize(sender, 'billing.manage'),
      { fingerprint, expectedDraftUpdatedAt, ...input } = invoiceIssueSchema.parse(raw)
    const requestHash = hash({
      ...input,
      discount: Number(input.discount).toFixed(2),
      items: input.items.map((row) => ({
        ...row,
        quantity: Number(row.quantity).toFixed(3),
        unitPrice: Number(row.unitPrice).toFixed(2),
      })),
    })
    return this.db.transaction(
      (db) => {
        const r = new BillingRepository(db),
          previous = r.byRequest(user.schoolId, input.requestId)
        if (previous) {
          assertRule(
            previous.requestHash === requestHash,
            'คำขอนี้ถูกใช้แล้วด้วยข้อมูลอื่น กรุณาค้นหาใบแจ้งหนี้เดิม',
          )
          return this.details(r, user.schoolId, previous.id)
        }
        const drafts = new InvoiceDraftRepository(db),
          saved = drafts.find(user.schoolId, input.requestId)
        if (saved) {
          assertRule(saved.status === 'draft', 'ร่างนี้ถูกออกเอกสารหรือยกเลิกแล้ว')
          assertRule(saved.updatedAt === expectedDraftUpdatedAt, 'ร่างถูกเปลี่ยนแล้ว กรุณาโหลดใหม่')
          assertRule(hash(saved.data) === hash(input), 'กรุณาบันทึกการแก้ไขร่างก่อนออกเอกสาร')
        } else assertRule(!expectedDraftUpdatedAt, 'ไม่พบร่างใบแจ้งหนี้')
        const preview = this.quote(r, user.schoolId, input)
        assertRule(preview.fingerprint === fingerprint, 'ข้อมูลถูกเปลี่ยนแล้ว กรุณาตรวจสอบยอดใหม่')
        const id = randomUUID(),
          now = new Date().toISOString(),
          number = r.nextNumber(user.schoolId, Number(input.issueDate.slice(0, 4)))
        r.issue(user.schoolId, id, number, input.requestId, requestHash, preview.snapshot, now)
        if (saved) {
          drafts.transition(saved.id, id)
          new AuditRepository(db).append(
            user.id,
            'invoice-draft.issue',
            'invoice_draft',
            saved.id,
            { status: 'draft' },
            { status: 'issued', invoiceId: id },
          )
        }
        new AuditRepository(db).append(user.id, 'invoice.issue', 'invoice', id, null, {
          number,
          ...preview.snapshot,
        })
        return this.details(r, user.schoolId, id)
      },
      { behavior: 'immediate' },
    )
  }
  drafts(sender: number, raw: InvoiceDraftListInput) {
    const { user } = this.auth.authorize(sender, 'billing.read')
    return new InvoiceDraftRepository(this.db).list(
      user.schoolId,
      invoiceDraftListSchema.parse(raw),
    )
  }
  getDraft(sender: number, id: string) {
    const { user } = this.auth.authorize(sender, 'billing.read')
    z.uuid().parse(id)
    const result = new InvoiceDraftRepository(this.db).find(user.schoolId, id)
    if (!result) throw new AppError('NOT_FOUND', 'ไม่พบร่างใบแจ้งหนี้')
    return result
  }
  saveDraft(sender: number, raw: InvoiceDraftSaveInput) {
    const { user } = this.auth.authorize(sender, 'billing.manage'),
      input = invoiceDraftSaveSchema.parse(raw)
    return this.db.transaction(
      (db) => {
        const r = new InvoiceDraftRepository(db),
          billing = new BillingRepository(db),
          previous = r.find(user.schoolId, input.data.requestId)
        if (previous) {
          assertRule(previous.status === 'draft', 'ร่างนี้ถูกออกเอกสารหรือยกเลิกแล้ว')
          assertRule(
            previous.updatedAt === input.expectedUpdatedAt,
            'ร่างถูกเปลี่ยนแล้ว กรุณาโหลดใหม่',
          )
        } else if (input.expectedUpdatedAt) throw new AppError('NOT_FOUND', 'ไม่พบร่างใบแจ้งหนี้')
        assertRule(
          !billing.byRequest(user.schoolId, input.data.requestId),
          'คำขอนี้ออกใบแจ้งหนี้แล้ว',
        )
        const snapshot = this.quote(billing, user.schoolId, input.data, true).snapshot,
          now = new Date(
            Math.max(Date.now(), previous ? Date.parse(previous.updatedAt) + 1 : 0),
          ).toISOString()
        r.save(user.schoolId, input.data, snapshot, now, !!previous)
        const result = r.find(user.schoolId, input.data.requestId)!
        new AuditRepository(db).append(
          user.id,
          previous ? 'invoice-draft.update' : 'invoice-draft.create',
          'invoice_draft',
          result.id,
          previous ? { ...previous } : null,
          { ...result },
        )
        return result
      },
      { behavior: 'immediate' },
    )
  }
  cancelDraft(sender: number, raw: InvoiceCancelInput) {
    const { user } = this.auth.authorize(sender, 'billing.manage'),
      input = invoiceCancelSchema.parse(raw)
    return this.db.transaction(
      (db) => {
        const r = new InvoiceDraftRepository(db),
          previous = r.find(user.schoolId, input.id)
        if (!previous) throw new AppError('NOT_FOUND', 'ไม่พบร่างใบแจ้งหนี้')
        assertRule(previous.status === 'draft', 'ร่างนี้ถูกออกเอกสารหรือยกเลิกแล้ว')
        assertRule(
          previous.updatedAt === input.expectedUpdatedAt,
          'ร่างถูกเปลี่ยนแล้ว กรุณาโหลดใหม่',
        )
        r.transition(input.id, null, input.reason)
        new AuditRepository(db).append(
          user.id,
          'invoice-draft.cancel',
          'invoice_draft',
          input.id,
          { status: 'draft' },
          { status: 'cancelled', reason: input.reason },
        )
        return r.find(user.schoolId, input.id)!
      },
      { behavior: 'immediate' },
    )
  }
  cancel(sender: number, raw: InvoiceCancelInput) {
    const { user } = this.auth.authorize(sender, 'billing.manage'),
      input = invoiceCancelSchema.parse(raw)
    return this.db.transaction(
      (db) => {
        const r = new BillingRepository(db),
          previous = this.details(r, user.schoolId, input.id)
        assertRule(previous.status === 'issued', 'ใบแจ้งหนี้ถูกยกเลิกแล้ว')
        assertRule(
          previous.updatedAt === input.expectedUpdatedAt,
          'ข้อมูลถูกเปลี่ยนแล้ว กรุณาโหลดใหม่',
        )
        const now = new Date(Math.max(Date.now(), Date.parse(previous.updatedAt) + 1)).toISOString()
        assertRule(previous.paid === '0.00', 'กรุณายกเลิกการรับชำระที่จัดสรรให้ใบแจ้งหนี้นี้ก่อน')
        r.cancel(input.id, input.reason, now)
        new AuditRepository(db).append(
          user.id,
          'invoice.cancel',
          'invoice',
          input.id,
          { status: previous.status },
          { status: 'cancelled', reason: input.reason },
        )
        return this.details(r, user.schoolId, input.id)
      },
      { behavior: 'immediate' },
    )
  }
}
