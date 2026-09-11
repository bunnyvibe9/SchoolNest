import { randomUUID, createHash } from 'node:crypto'
import { Decimal } from 'decimal.js'
import { z } from 'zod'
import type { SchoolDatabase } from '../database/database'
import type { AuthService } from './auth.service'
import { BillingRepository, invoiceBalance } from '../repositories/billing.repository'
import { PaymentRepository } from '../repositories/payment.repository'
import { AuditRepository } from '../repositories/audit.repository'
import { AppError } from '../utils/errors'
import { assertRule } from './academic-rules'
import { schoolDate } from './enrollment-rules'
import {
  paymentCreateSchema,
  paymentCancelSchema,
  paymentListSchema,
  type PaymentCreateInput,
  type PaymentCancelInput,
  type PaymentListInput,
  type PaymentDetails,
} from '../../shared/schemas/payment'
const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP })
export class PaymentService {
  constructor(
    private readonly db: SchoolDatabase,
    private readonly auth: AuthService,
  ) {}
  list(sender: number, raw: PaymentListInput) {
    const { user } = this.auth.authorize(sender, 'billing.read')
    return new PaymentRepository(this.db).list(user.schoolId, paymentListSchema.parse(raw))
  }
  private details(r: PaymentRepository, schoolId: string, id: string): PaymentDetails {
    const row = r.find(schoolId, id)
    if (!row) throw new AppError('NOT_FOUND', 'ไม่พบการรับชำระ')
    return {
      id: row.id,
      number: row.number,
      studentId: row.studentId,
      studentCode: row.studentCode,
      studentName: row.studentName,
      date: row.date,
      method: row.method,
      reference: row.reference,
      note: row.note,
      amount: row.amount.toFixed(2),
      status: row.status,
      reason: row.reason,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      allocations: r.allocations(id),
    }
  }
  get(sender: number, id: string) {
    const { user } = this.auth.authorize(sender, 'billing.read')
    z.uuid().parse(id)
    return this.details(new PaymentRepository(this.db), user.schoolId, id)
  }
  create(sender: number, raw: PaymentCreateInput) {
    const { user } = this.auth.authorize(sender, 'billing.manage'),
      input = paymentCreateSchema.parse(raw)
    const requestHash = createHash('sha256')
      .update(
        JSON.stringify({
          ...input,
          amount: new D(input.amount).toFixed(2),
          allocations: [...input.allocations]
            .sort((a, b) => a.invoiceId.localeCompare(b.invoiceId))
            .map((row) => ({ ...row, amount: new D(row.amount).toFixed(2) })),
        }),
      )
      .digest('hex')
    return this.db.transaction(
      (db) => {
        const r = new PaymentRepository(db),
          billing = new BillingRepository(db),
          previous = r.byRequest(user.schoolId, input.requestId)
        if (previous) {
          assertRule(
            previous.requestHash === requestHash,
            'คำขอนี้ถูกใช้แล้วด้วยข้อมูลอื่น กรุณาค้นหาการรับชำระเดิม',
          )
          return this.details(r, user.schoolId, previous.id)
        }
        assertRule(input.date <= schoolDate(), 'วันที่รับชำระต้องไม่เป็นวันล่วงหน้า')
        assertRule(
          input.allocations.reduce((sum, row) => sum.plus(row.amount), new D(0)).eq(input.amount),
          'ยอดจัดสรรต้องเท่ากับยอดรับชำระ',
        )
        const pupil = billing.student(user.schoolId, input.studentId)
        if (!pupil) throw new AppError('NOT_FOUND', 'ไม่พบนักเรียนในโรงเรียนนี้')
        const allocations = input.allocations.map((row) => {
          const bill = billing.find(user.schoolId, row.invoiceId)
          if (!bill) throw new AppError('NOT_FOUND', 'ไม่พบใบแจ้งหนี้')
          assertRule(
            bill.studentId === input.studentId,
            'ใบแจ้งหนี้ทั้งหมดต้องเป็นของนักเรียนคนเดียวกัน',
          )
          assertRule(bill.status === 'issued', 'ใบแจ้งหนี้ถูกยกเลิกแล้ว')
          assertRule(
            bill.updatedAt === row.expectedUpdatedAt,
            'ยอดคงเหลือถูกเปลี่ยนแล้ว กรุณาโหลดใบแจ้งหนี้ใหม่',
          )
          assertRule(input.date >= bill.issueDate, 'วันที่รับชำระต้องไม่น้อยกว่าวันออกใบแจ้งหนี้')
          assertRule(
            new D(row.amount).lte(invoiceBalance(bill.total, bill.paidCents, bill.status).balance),
            'จำนวนเงินเกินยอดคงเหลือ',
          )
          return {
            invoiceId: bill.id,
            invoiceNumber: bill.number,
            amount: new D(row.amount).toFixed(2),
          }
        })
        const id = randomUUID(),
          now = new Date().toISOString(),
          number = r.number(user.schoolId, Number(input.date.slice(0, 4)))
        r.create(
          {
            id,
            schoolId: user.schoolId,
            studentId: pupil.id,
            studentCode: pupil.studentCode,
            studentName: `${pupil.firstName} ${pupil.lastName}`,
            requestId: input.requestId,
            requestHash,
            number,
            date: input.date,
            method: input.method,
            reference: input.reference,
            note: input.note,
            amount: Number(input.amount),
            createdAt: now,
            updatedAt: now,
          },
          allocations,
        )
        new AuditRepository(db).append(user.id, 'payment.create', 'payment', id, null, {
          number,
          studentId: input.studentId,
          amount: new D(input.amount).toFixed(2),
          allocations,
        })
        return this.details(r, user.schoolId, id)
      },
      { behavior: 'immediate' },
    )
  }
  cancel(sender: number, raw: PaymentCancelInput) {
    const { user } = this.auth.authorize(sender, 'billing.manage'),
      input = paymentCancelSchema.parse(raw)
    return this.db.transaction(
      (db) => {
        const r = new PaymentRepository(db),
          previous = this.details(r, user.schoolId, input.id)
        assertRule(previous.status === 'posted', 'การรับชำระถูกยกเลิกแล้ว')
        assertRule(
          previous.updatedAt === input.expectedUpdatedAt,
          'ข้อมูลถูกเปลี่ยนแล้ว กรุณาโหลดใหม่',
        )
        r.cancel(
          input.id,
          input.reason,
          new Date(Math.max(Date.now(), Date.parse(previous.updatedAt) + 1)).toISOString(),
        )
        new AuditRepository(db).append(
          user.id,
          'payment.cancel',
          'payment',
          input.id,
          { status: 'posted', allocations: previous.allocations },
          { status: 'cancelled', reason: input.reason },
        )
        return this.details(r, user.schoolId, input.id)
      },
      { behavior: 'immediate' },
    )
  }
}
