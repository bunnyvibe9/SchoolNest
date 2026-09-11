import { z } from 'zod'
import { moneySchema } from './billing'
import { listSchema } from './user'
const positive = moneySchema.refine((v) => Number(v) > 0, 'จำนวนเงินต้องมากกว่า 0')
export const paymentCreateSchema = z
  .strictObject({
    requestId: z.uuid(),
    studentId: z.uuid(),
    date: z.iso.date(),
    method: z.enum(['cash', 'transfer', 'card']),
    reference: z.string().trim().max(200),
    note: z.string().trim().max(1000),
    amount: positive,
    allocations: z
      .array(
        z.strictObject({
          invoiceId: z.uuid(),
          expectedUpdatedAt: z.iso.datetime(),
          amount: positive,
        }),
      )
      .min(1)
      .max(100),
  })
  .refine(
    (v) => new Set(v.allocations.map((a) => a.invoiceId)).size === v.allocations.length,
    'ใบแจ้งหนี้ซ้ำ',
  )
  .refine((v) => v.method === 'cash' || v.reference.length > 0, 'กรุณาระบุเลขอ้างอิงการชำระเงิน')
export const paymentListSchema = listSchema.extend({
  studentId: z.uuid().optional(),
  status: z.enum(['posted', 'cancelled']).optional(),
})
export const paymentCancelSchema = z.strictObject({
  id: z.uuid(),
  expectedUpdatedAt: z.iso.datetime(),
  reason: z.string().trim().min(1).max(1000),
})
export type PaymentCreateInput = z.infer<typeof paymentCreateSchema>
export type PaymentListInput = z.infer<typeof paymentListSchema>
export type PaymentCancelInput = z.infer<typeof paymentCancelSchema>
export interface PaymentSummary {
  id: string
  number: string
  studentId: string
  studentCode: string
  studentName: string
  date: string
  method: 'cash' | 'transfer' | 'card'
  amount: string
  status: 'posted' | 'cancelled'
  updatedAt: string
}
export interface PaymentDetails extends PaymentSummary {
  reference: string
  note: string
  reason: string
  createdAt: string
  allocations: { invoiceId: string; invoiceNumber: string; amount: string }[]
}
