import type { IpcRegistrar } from './register'
import type { ScoresService } from '../services/scores.service'
import { academicIdSchema } from '../../shared/schemas/academic'
import {
  studentGradeHistorySchema,
  scoreSheetCreateSchema,
  scoresSaveSchema,
  scoreSheetCancelSchema,
  gradeFinalizeSchema,
  gradeReopenSchema,
} from '../../shared/schemas/scores'
export function registerScoresIpc(handle: IpcRegistrar, service: ScoresService) {
  handle('grade:student-history', studentGradeHistorySchema, (input, sender) =>
    service.studentHistory(sender, input),
  )
  handle('scores:book', academicIdSchema, ({ id }, sender) => service.book(sender, id))
  handle('scores:get', academicIdSchema, ({ id }, sender) => service.get(sender, id))
  handle('scores:create', scoreSheetCreateSchema, (input, sender) => service.create(sender, input))
  handle('scores:save', scoresSaveSchema, (input, sender) => service.save(sender, input))
  handle('scores:cancel', scoreSheetCancelSchema, (input, sender) => service.cancel(sender, input))
  handle('grade:preview', academicIdSchema, ({ id }, sender) => service.preview(sender, id))
  handle('grade:finalize', gradeFinalizeSchema, (input, sender) => service.finalize(sender, input))
  handle('grade:revision', academicIdSchema, ({ id }, sender) => service.revision(sender, id))
  handle('grade:reopen', gradeReopenSchema, (input, sender) => service.reopen(sender, input))
}
