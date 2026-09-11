import { z } from 'zod'
import { listSchema } from './user'
export const moneySchema = z
  .string()
  .regex(/^(?:0|[1-9]\d{0,8})(?:\.\d{1,2})?$/, 'จำนวนเงินต้องไม่ติดลบและมีทศนิยมไม่เกิน 2 ตำแหน่ง')
export const quantitySchema = z
  .string()
  .regex(/^(?:0|[1-9]\d{0,5})(?:\.\d{1,3})?$/)
  .refine((v) => Number(v) > 0, 'จำนวนต้องมากกว่า 0')
export const feeListSchema = listSchema.extend({ active: z.boolean().optional() })
export const feeSaveSchema = z
  .strictObject({
    id: z.uuid().optional(),
    expectedUpdatedAt: z.iso.datetime().optional(),
    code: z.string().trim().min(1).max(40),
    name: z.string().trim().min(1).max(200),
    defaultAmount: moneySchema,
    active: z.boolean(),
  })
  .refine((v) => !!v.id === !!v.expectedUpdatedAt, 'ต้องระบุรหัสและรุ่นข้อมูลพร้อมกัน')
export const invoiceDraftSchema = z
  .strictObject({
    requestId: z.uuid(),
    studentId: z.uuid(),
    issueDate: z.iso.date(),
    dueDate: z.iso.date(),
    note: z.string().trim().max(1000),
    discount: moneySchema,
    items: z
      .array(
        z.strictObject({
          feeTypeId: z.uuid(),
          description: z.string().trim().max(500),
          quantity: quantitySchema,
          unitPrice: moneySchema,
        }),
      )
      .min(1)
      .max(100),
  })
  .refine((v) => v.dueDate >= v.issueDate, 'วันครบกำหนดต้องไม่น้อยกว่าวันออกใบแจ้งหนี้')
export const invoiceIssueSchema = invoiceDraftSchema.safeExtend({
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  expectedDraftUpdatedAt: z.iso.datetime().optional(),
})
export const invoiceListSchema = listSchema.extend({
  outstanding: z.boolean().optional(),
  status: z.enum(['issued', 'cancelled']).optional(),
  studentId: z.uuid().optional(),
})
export const invoiceCancelSchema = z.strictObject({
  id: z.uuid(),
  expectedUpdatedAt: z.iso.datetime(),
  reason: z.string().trim().min(1).max(1000),
})
export const invoiceDraftSaveSchema = z.strictObject({
  data: invoiceDraftSchema.safeExtend({ requestId: z.uuidv4() }),
  expectedUpdatedAt: z.iso.datetime().optional(),
})
export const invoiceDraftListSchema = listSchema.extend({
  status: z.enum(['draft', 'issued', 'cancelled']).optional(),
})
export type InvoiceDraftSaveInput = z.infer<typeof invoiceDraftSaveSchema>
export type InvoiceDraftListInput = z.infer<typeof invoiceDraftListSchema>
export interface SavedInvoiceDraft {
  id: string
  data: InvoiceDraftInput
  snapshot: InvoiceSnapshot
  status: 'draft' | 'issued' | 'cancelled'
  invoiceId: string | null
  reason: string
  updatedAt: string
  createdAt: string
}
export interface InvoiceDraftSummary {
  id: string
  studentCode: string
  studentName: string
  issueDate: string
  total: string
  status: 'draft' | 'issued' | 'cancelled'
  updatedAt: string
}
export type FeeSaveInput = z.infer<typeof feeSaveSchema>
export type FeeListInput = z.infer<typeof feeListSchema>
export type InvoiceDraftInput = z.infer<typeof invoiceDraftSchema>
export type InvoiceIssueInput = z.infer<typeof invoiceIssueSchema>
export type InvoiceListInput = z.infer<typeof invoiceListSchema>
export type InvoiceCancelInput = z.infer<typeof invoiceCancelSchema>
export interface FeeItem {
  id: string
  code: string
  name: string
  defaultAmount: string
  active: boolean
  updatedAt: string
}
export interface InvoiceLine {
  feeTypeId: string
  feeCode: string
  feeName: string
  description: string
  quantity: string
  unitPrice: string
  amount: string
}
export interface InvoiceSnapshot {
  studentId: string
  studentCode: string
  studentName: string
  schoolName: string
  schoolAddress: string
  issueDate: string
  dueDate: string
  note: string
  items: InvoiceLine[]
  subtotal: string
  discount: string
  total: string
}
export interface InvoicePreview {
  snapshot: InvoiceSnapshot
  fingerprint: string
}
export interface InvoiceSummary {
  paid: string
  balance: string
  id: string
  number: string
  studentId: string
  studentCode: string
  studentName: string
  issueDate: string
  dueDate: string
  total: string
  status: 'issued' | 'cancelled'
  updatedAt: string
}
export interface FinanceReport {
  date: string
  invoiceCount: number
  billed: string
  paid: string
  balance: string
  aging: { id: string; count: number; balance: string }[]
}
export interface InvoiceDetails extends InvoiceSnapshot {
  paid: string
  balance: string
  id: string
  number: string
  status: 'issued' | 'cancelled'
  reason: string
  createdAt: string
  updatedAt: string
}
