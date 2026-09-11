import type { IpcRegistrar } from './register'
import type { TimetableService } from '../services/timetable.service'
import { academicIdSchema } from '../../shared/schemas/academic'
import {
  timetableExceptionListSchema,
  timetableExceptionSaveSchema,
  timetableListSchema,
  timetableSaveSchema,
} from '../../shared/schemas/timetable'
export function registerTimetableIpc(handle: IpcRegistrar, service: TimetableService) {
  handle('timetable:exceptions', timetableExceptionListSchema, (input, sender) =>
    service.exceptions(sender, input),
  )
  handle('timetable:save-exception', timetableExceptionSaveSchema, (input, sender) =>
    service.saveException(sender, input),
  )
  handle('timetable:list', timetableListSchema, (input, senderId) => service.list(senderId, input))
  handle('timetable:get', academicIdSchema, ({ id }, senderId) => service.get(senderId, id))
  handle('timetable:save', timetableSaveSchema, (input, senderId) => service.save(senderId, input))
}
