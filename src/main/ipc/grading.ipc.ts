import type { IpcRegistrar } from './register'
import type { GradingService } from '../services/grading.service'
import { academicIdSchema } from '../../shared/schemas/academic'
import { gradingListSchema, gradingSaveSchema } from '../../shared/schemas/grading'
export function registerGradingIpc(handle: IpcRegistrar, service: GradingService) {
  handle('grading:list', gradingListSchema, (input, sender) => service.list(sender, input))
  handle('grading:get', academicIdSchema, ({ id }, sender) => service.get(sender, id))
  handle('grading:save', gradingSaveSchema, (input, sender) => service.save(sender, input))
}
