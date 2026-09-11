import type { IpcRegistrar } from './register'
import type { BillingService } from '../services/billing.service'
import { academicIdSchema } from '../../shared/schemas/academic'
import { listSchema } from '../../shared/schemas/user'
import {
  feeListSchema,
  feeSaveSchema,
  invoiceDraftSchema,
  invoiceIssueSchema,
  invoiceListSchema,
  invoiceCancelSchema,
} from '../../shared/schemas/billing'
export function registerBillingIpc(handle: IpcRegistrar, service: BillingService) {
  handle('billing:fees', feeListSchema, (input, sender) => service.fees(sender, input))
  handle('billing:save-fee', feeSaveSchema, (input, sender) => service.saveFee(sender, input))
  handle('billing:students', listSchema, (input, sender) => service.students(sender, input))
  handle('billing:list', invoiceListSchema, (input, sender) => service.list(sender, input))
  handle('billing:get', academicIdSchema, ({ id }, sender) => service.get(sender, id))
  handle('billing:preview', invoiceDraftSchema, (input, sender) => service.preview(sender, input))
  handle('billing:issue', invoiceIssueSchema, (input, sender) => service.issue(sender, input))
  handle('billing:cancel', invoiceCancelSchema, (input, sender) => service.cancel(sender, input))
}
