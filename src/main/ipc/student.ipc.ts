import { z } from 'zod'
import type { IpcRegistrar } from './register'
import type { StudentService } from '../services/student.service'
import type { EnrollmentService } from '../services/enrollment.service'
import {
  guardianUpdateSchema,
  studentListSchema,
  studentSaveSchema,
  enrollmentCreateSchema,
  enrollmentTransferSchema,
  enrollmentEndSchema,
  enrollmentReopenSchema,
  enrollmentCorrectTransferSchema,
  enrollmentCancelTransferSchema,
} from '../../shared/schemas/student'
export function registerStudentIpc(
  handle: IpcRegistrar,
  students: StudentService,
  enrollments: EnrollmentService,
) {
  handle('guardian:update', guardianUpdateSchema, (input, senderId) =>
    students.updateGuardian(senderId, input),
  )
  handle('student:list', studentListSchema, (input, senderId) => students.list(senderId, input))
  handle('student:get', z.strictObject({ id: z.uuid() }), (input, senderId) =>
    students.get(senderId, input.id),
  )
  handle('student:save', studentSaveSchema, (input, senderId) => students.save(senderId, input))
  handle('guardian:references', studentListSchema, (input, senderId) =>
    students.guardianReferences(senderId, input),
  )
  handle('enrollment:create', enrollmentCreateSchema, (input, senderId) =>
    enrollments.create(senderId, input),
  )
  handle('enrollment:transfer', enrollmentTransferSchema, (input, senderId) =>
    enrollments.transfer(senderId, input),
  )
  handle('enrollment:cancel-transfer', enrollmentCancelTransferSchema, (input, sender) =>
    enrollments.cancelTransfer(sender, input),
  )
  handle('enrollment:correct-transfer', enrollmentCorrectTransferSchema, (input, senderId) =>
    enrollments.correctTransfer(senderId, input),
  )
  handle('enrollment:reopen', enrollmentReopenSchema, (input, senderId) =>
    enrollments.reopen(senderId, input),
  )
  handle('enrollment:end', enrollmentEndSchema, (input, senderId) =>
    enrollments.end(senderId, input),
  )
}
