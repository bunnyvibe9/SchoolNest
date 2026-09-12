import { z } from 'zod'
import { isAbsolute } from 'node:path'
const path = z.string().min(1).max(32768).refine(isAbsolute)
export const restoreWorkerRequest = z.strictObject({
  id: z.uuid(),
  sourceFile: path,
  root: path,
  migrationsFolder: path,
  schoolId: z.uuid(),
})
export const restoreWorkerResponse = z.discriminatedUnion('ok', [
  z.strictObject({
    ok: z.literal(true),
    result: z
      .strictObject({
        id: z.uuid(),
        schoolId: z.uuid(),
        digest: z.string().regex(/^[a-f0-9]{64}$/),
        sourceMigrations: z.number().int().positive().max(10000),
        migrations: z.number().int().positive().max(10000),
      })
      .refine((v) => v.sourceMigrations <= v.migrations),
  }),
  z.strictObject({ ok: z.literal(false), code: z.string().regex(/^[A-Z][A-Z0-9_]{0,79}$/) }),
])
