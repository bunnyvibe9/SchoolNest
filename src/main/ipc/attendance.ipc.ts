import type { IpcRegistrar } from './register'
import type { AttendanceService } from '../services/attendance.service'
import { academicIdSchema } from '../../shared/schemas/academic'
import {
  studentAttendanceSchema,
  attendanceListSchema,
  attendanceCreateSchema,
  attendanceSaveSchema,
  attendanceTransitionSchema,
} from '../../shared/schemas/attendance'
export function registerAttendanceIpc(handle: IpcRegistrar, service: AttendanceService) {
  handle('attendance:history', studentAttendanceSchema, (input, sender) =>
    service.history(sender, input),
  )
  handle('attendance:courses', attendanceListSchema, (input, sender) =>
    service.courses(sender, input),
  )
  handle('attendance:list', attendanceListSchema, (input, sender) => service.list(sender, input))
  handle('attendance:slots', attendanceListSchema, (input, sender) => service.slots(sender, input))
  handle('attendance:get', academicIdSchema, ({ id }, sender) => service.get(sender, id))
  handle('attendance:create', attendanceCreateSchema, (input, sender) =>
    service.create(sender, input),
  )
  handle('attendance:save', attendanceSaveSchema, (input, sender) => service.save(sender, input))
  handle('attendance:transition', attendanceTransitionSchema, (input, sender) =>
    service.transition(sender, input),
  )
}
