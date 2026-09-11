import type { IpcRegistrar } from './register'
import type { PaymentService } from '../services/payment.service'
import { academicIdSchema } from '../../shared/schemas/academic'
import {
  paymentCreateSchema,
  paymentListSchema,
  paymentCancelSchema,
} from '../../shared/schemas/payment'
export function registerPaymentIpc(handle: IpcRegistrar, service: PaymentService) {
  handle('payment:list', paymentListSchema, (input, sender) => service.list(sender, input))
  handle('payment:get', academicIdSchema, ({ id }, sender) => service.get(sender, id))
  handle('payment:create', paymentCreateSchema, (input, sender) => service.create(sender, input))
  handle('payment:cancel', paymentCancelSchema, (input, sender) => service.cancel(sender, input))
}
