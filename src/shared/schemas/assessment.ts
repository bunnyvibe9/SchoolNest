import { z } from 'zod'
import { listSchema } from './user'
const positiveDecimal = (max: number) =>
  z
    .string()
    .regex(/^(?:0|[1-9]\d{0,4})(?:\.\d{1,2})?$/)
    .refine((value) => Number(value) > 0 && Number(value) <= max)
export const assessmentDataSchema = z.strictObject({
  courseId: z.uuid(),
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000),
  maxScore: positiveDecimal(10000),
  weight: positiveDecimal(100),
  sortOrder: z.number().int().min(0).max(10000),
  active: z.boolean(),
})
export const assessmentSaveSchema = assessmentDataSchema
  .extend({ id: z.uuid().optional(), expectedUpdatedAt: z.iso.datetime().optional() })
  .refine((value) => !!value.id === !!value.expectedUpdatedAt, 'ต้องระบุรุ่นข้อมูลเมื่อแก้ไข')
export const assessmentListSchema = listSchema.extend({
  courseId: z.uuid(),
  active: z.boolean().optional(),
})
export type AssessmentData = z.infer<typeof assessmentDataSchema>
export type AssessmentSaveInput = z.infer<typeof assessmentSaveSchema>
export type AssessmentListInput = z.infer<typeof assessmentListSchema>
export interface AssessmentItem extends AssessmentData {
  id: string
  updatedAt: string
}
// Inputs have at most two decimal places; sum integer hundredths, not binary fractions.
export function assessmentWeightTotal(weights: number[]) {
  return weights.reduce((total, weight) => total + Math.round(weight * 100), 0)
}
