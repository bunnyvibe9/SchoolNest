import { z } from 'zod'
import { listSchema } from './user'
export const auditListSchema = listSchema
  .extend({
    action: z.string().trim().max(80).default(''),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    actor: z.enum(['all', 'user', 'system']).default('all'),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, 'วันสิ้นสุดต้องไม่ก่อนวันเริ่มต้น')
export type AuditListInput = z.infer<typeof auditListSchema>
export interface AuditEntry {
  id: string
  userId: string | null
  username: string | null
  action: string
  entityType: string
  entityId: string
  createdAt: string
}
