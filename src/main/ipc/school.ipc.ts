import { z } from 'zod'
import { schoolUpdateSchema } from '../../shared/schemas/school'
import type { SchoolService } from '../services/school.service'
import type { IpcRegistrar } from './register'
export function registerSchoolIpc(handle: IpcRegistrar, service: SchoolService) {
  handle('school:get', z.undefined(), (_, senderId) => service.get(senderId))
  handle('school:update', schoolUpdateSchema, (input, senderId) => service.update(senderId, input))
}
