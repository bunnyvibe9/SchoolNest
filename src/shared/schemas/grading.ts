import { z } from 'zod'
import { listSchema } from './user'
const decimal = z.string().regex(/^(?:0|[1-9]\d{0,3})(?:\.\d{1,2})?$/)
const percentage = decimal.refine((value) => Number(value) <= 100)
export function completeGradeRanges(
  ranges: { minScore: number; maxScore: number; gradePoint: number }[],
) {
  const sorted = [...ranges].sort((a, b) => a.minScore - b.minScore)
  return (
    sorted.length > 0 &&
    sorted[0]!.minScore === 0 &&
    sorted.at(-1)!.maxScore === 100 &&
    sorted.every(
      (row, i) =>
        Number.isFinite(row.gradePoint) &&
        row.gradePoint >= 0 &&
        row.minScore < row.maxScore &&
        (i === 0 || sorted[i - 1]!.maxScore === row.minScore),
    )
  )
}
export const gradingSaveSchema = z
  .strictObject({
    id: z.uuid().optional(),
    expectedUpdatedAt: z.iso.datetime().optional(),
    name: z.string().trim().min(1).max(200),
    description: z.string().trim().max(1000),
    active: z.boolean(),
    ranges: z
      .array(
        z.strictObject({
          minScore: percentage,
          maxScore: percentage,
          grade: z.string().trim().min(1).max(20),
          gradePoint: decimal,
        }),
      )
      .min(1)
      .max(30),
  })
  .refine((v) => !!v.id === !!v.expectedUpdatedAt, 'ต้องระบุรหัสและรุ่นข้อมูลพร้อมกัน')
  .refine(
    (v) => new Set(v.ranges.map((r) => r.grade)).size === v.ranges.length,
    'ชื่อเกรดต้องไม่ซ้ำ',
  )
  .refine(
    (v) =>
      completeGradeRanges(
        v.ranges.map((r) => ({
          ...r,
          minScore: Number(r.minScore),
          maxScore: Number(r.maxScore),
          gradePoint: Number(r.gradePoint),
        })),
      ),
    'เกณฑ์ต้องครอบคลุม 0–100 โดยไม่มีช่องว่างหรือช่วงทับซ้อน',
  )
export const gradingListSchema = listSchema.extend({ active: z.boolean().optional() })
export type GradingSaveInput = z.infer<typeof gradingSaveSchema>
export type GradingListInput = z.infer<typeof gradingListSchema>
export interface GradingItem {
  id: string
  name: string
  description: string
  active: boolean
  updatedAt: string
}
export interface GradingDetails extends GradingItem {
  ranges: GradingSaveInput['ranges']
  locked: boolean
}
