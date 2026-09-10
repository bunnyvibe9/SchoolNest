import type { IpcRegistrar } from './register'
import type { TimetableService } from '../services/timetable.service'
import { academicIdSchema } from '../../shared/schemas/academic'
import { timetableListSchema, timetableSaveSchema } from '../../shared/schemas/timetable'
export function registerTimetableIpc(handle: IpcRegistrar, service: TimetableService) {
  handle('timetable:list', timetableListSchema, (input, senderId) => service.list(senderId, input))
  handle('timetable:get', academicIdSchema, ({ id }, senderId) => service.get(senderId, id))
  handle('timetable:save', timetableSaveSchema, (input, senderId) => service.save(senderId, input))
}
