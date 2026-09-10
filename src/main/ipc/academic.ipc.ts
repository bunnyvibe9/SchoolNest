import { z } from 'zod'
import type { IpcRegistrar } from './register'
import type { AcademicService } from '../services/academic.service'
import {
  academicIdSchema,
  academicListSchema,
  saveAcademicSchema,
  academicKindSchema,
  referenceListSchema,
  referenceGetSchema,
} from '../../shared/schemas/academic'
export function registerAcademicIpc(handle: IpcRegistrar, service: AcademicService) {
  // Names are a closed application catalog, never renderer-provided SQL/table names.
  for (const kind of academicKindSchema.options) {
    handle(`${kind}:list`, academicListSchema, (input, senderId) =>
      service.list(senderId, kind, input),
    )
    handle(`${kind}:get`, academicIdSchema, (input, senderId) => service.get(senderId, kind, input))
    handle(
      `${kind}:save`,
      saveAcademicSchema.refine((input) => input.kind === kind),
      (input, senderId) => service.save(senderId, input),
    )
  }
  handle('academic:references', referenceListSchema, ({ kind, ...query }, senderId) =>
    service.references(senderId, kind, query),
  )
  handle('academic:reference', referenceGetSchema, ({ kind, id }, senderId) =>
    service.reference(senderId, kind, id),
  )
  handle('academic:grading-schemes', z.undefined(), (_, senderId) => service.schemes(senderId))
}
