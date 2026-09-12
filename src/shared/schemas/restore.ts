import { z } from 'zod'
import { loginSchema } from './setup'
export const restoreTokenSchema = z.strictObject({ token: z.uuid() })
export const restoreCommitSchema = restoreTokenSchema.extend({
  password: loginSchema.shape.password,
  confirmed: z.literal(true),
})
export interface RestorePreview {
  token: string
  fileName: string
  expiresAt: string
  sourceMigrations: number
  migrations: number
}
