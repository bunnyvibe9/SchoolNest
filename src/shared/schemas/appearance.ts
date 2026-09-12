import { z } from 'zod'
export const themeSchema = z.enum(['light', 'dark', 'system'])
export const appearanceOwnerSchema = z.strictObject({ userId: z.uuid() })
export const appearanceSaveSchema = appearanceOwnerSchema.extend({
  theme: themeSchema,
  expectedUpdatedAt: z.iso.datetime().nullable(),
})
export type AppearanceOwner = z.infer<typeof appearanceOwnerSchema>
export type AppearanceInput = z.infer<typeof appearanceSaveSchema>
export interface AppearancePreference {
  theme: z.infer<typeof themeSchema> | null
  updatedAt: string | null
}
