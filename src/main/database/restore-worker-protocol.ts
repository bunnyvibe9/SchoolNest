import { z } from 'zod'
import { isAbsolute } from 'node:path'
const path = z.string().min(1).max(32768).refine(isAbsolute)
const staged = z
  .strictObject({
    id: z.uuid(),
    schoolId: z.uuid(),
    digest: z.string().regex(/^[a-f0-9]{64}$/),
    sourceMigrations: z.number().int().positive().max(10000),
    migrations: z.number().int().positive().max(10000),
  })
  .refine((v) => v.sourceMigrations <= v.migrations)
export const restoreWorkerRequest = z.discriminatedUnion('operation', [
  z.strictObject({
    operation: z.literal('stage'),
    id: z.uuid(),
    sourceFile: path,
    root: path,
    migrationsFolder: path,
    schoolId: z.uuid(),
  }),
  z.strictObject({ operation: z.literal('verify'), file: path, schoolId: z.uuid().optional() }),
  z.strictObject({ operation: z.literal('finalize'), file: path, schoolId: z.uuid().optional() }),
  z.strictObject({ operation: z.literal('intent'), root: path, staged }),
])
export const restoreWorkerResponse = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true), result: staged.nullable() }),
  z.strictObject({ ok: z.literal(false), code: z.string().regex(/^[A-Z][A-Z0-9_]{0,79}$/) }),
])
export type WorkerRequest = z.infer<typeof restoreWorkerRequest>
export type WorkerResponse = z.infer<typeof restoreWorkerResponse>
