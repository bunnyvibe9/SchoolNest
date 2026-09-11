import { z } from 'zod'
export const exportSchema = z
  .strictObject({
    kind: z.enum(['students', 'attendance', 'grades', 'invoices', 'payments']),
    format: z.enum(['csv', 'xlsx']),
    search: z.string().trim().max(100).default(''),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    includeHistory: z.boolean().default(false),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, 'วันสิ้นสุดต้องไม่ก่อนวันเริ่มต้น')
  .refine((v) => v.kind !== 'students' || (!v.from && !v.to), 'ทะเบียนนักเรียนไม่ใช้ช่วงวันที่')
export type ExportInput = z.infer<typeof exportSchema>
export type ExportResult =
  { cancelled: true } | { cancelled: false; rows: number; fileName: string }
export const exportDomains = {
  students: 'student',
  attendance: 'attendance',
  grades: 'grade',
  invoices: 'billing',
  payments: 'billing',
} as const
