import { z } from 'zod'
export const backupPolicySchema = z.strictObject({
  enabled: z.boolean(),
  expectedUpdatedAt: z.iso.datetime().nullable(),
  confirmed: z.literal(true),
})
export type BackupPolicyInput = z.infer<typeof backupPolicySchema>
export interface BackupPolicy {
  enabled: boolean
  updatedAt: string | null
  invalid: boolean
}
