import { z } from 'zod'
import {
  listSchema,
  profileReferenceSchema,
  userCreateSchema,
  userUpdateSchema,
  resetPasswordSchema,
  roleSaveSchema,
} from '../../shared/schemas/user'
import type { UserService } from '../services/user.service'
import type { RoleService } from '../services/role.service'
import type { IpcRegistrar } from './register'
export function registerUserIpc(handle: IpcRegistrar, users: UserService, roles: RoleService) {
  handle('user:profile-references', profileReferenceSchema, (input, senderId) =>
    users.profileReferences(senderId, input),
  )
  handle('user:list', listSchema, (input, senderId) => users.list(senderId, input))
  handle('user:create', userCreateSchema, (input, senderId) => users.create(senderId, input))
  handle('user:update', userUpdateSchema, (input, senderId) => users.update(senderId, input))
  handle('user:reset-password', resetPasswordSchema, async (input, senderId) => {
    await users.resetPassword(senderId, input)
    return null
  })
  handle('role:list', z.undefined(), (_, senderId) => roles.list(senderId))
  handle('role:save', roleSaveSchema, (input, senderId) => {
    roles.save(senderId, input)
    return null
  })
}
