import { z } from 'zod'
export const importTokenSchema = z.strictObject({ token: z.uuid() })
export const importPageSchema = importTokenSchema.extend({
  page: z.number().int().min(1).max(10000).default(1),
  errorsOnly: z.boolean().default(false),
})
export interface ImportPreview {
  token: string
  fileName: string
  total: number
  invalidRows: number
  expiresAt: string
}
export interface ImportRow {
  id: string
  values: Record<string, string>
  errors: string[]
}
export interface ImportPage {
  items: ImportRow[]
  total: number
}
