import type { IpcRegistrar } from './register'
import type { AssessmentService } from '../services/assessment.service'
import { academicIdSchema } from '../../shared/schemas/academic'
import { assessmentListSchema, assessmentSaveSchema } from '../../shared/schemas/assessment'
export function registerAssessmentIpc(handle: IpcRegistrar, service: AssessmentService) {
  handle('assessment:list', assessmentListSchema, (input, senderId) =>
    service.list(senderId, input),
  )
  handle('assessment:get', academicIdSchema, ({ id }, senderId) => service.get(senderId, id))
  handle('assessment:save', assessmentSaveSchema, (input, senderId) =>
    service.save(senderId, input),
  )
}
