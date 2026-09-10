import { z } from 'zod'
import { setupSchema } from './setup'
export const schoolUpdateSchema = setupSchema.shape.school.extend({
  expectedUpdatedAt: z.iso.datetime(),
})
export type SchoolUpdateInput = z.infer<typeof schoolUpdateSchema>
export interface SchoolDetails {
  id: string
  code: string
  nameTh: string
  nameEn: string | null
  address: string | null
  phone: string | null
  email: string | null
  updatedAt: string
}
