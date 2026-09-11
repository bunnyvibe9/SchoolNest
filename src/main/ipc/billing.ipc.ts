import { z } from 'zod'
import type { IpcRegistrar } from './register'
import type { BillingService } from '../services/billing.service'
import { academicIdSchema } from '../../shared/schemas/academic'
import { listSchema } from '../../shared/schemas/user'
import {
  invoiceDraftSaveSchema,
  invoiceDraftListSchema,
  feeListSchema,
  feeSaveSchema,
  invoiceDraftSchema,
  invoiceIssueSchema,
  invoiceListSchema,
  invoiceCancelSchema,
} from '../../shared/schemas/billing'
export function registerBillingIpc(handle: IpcRegistrar, service: BillingService) {
  handle('billing:report', z.undefined(), (_, sender) => service.report(sender))
  handle('billing:drafts', invoiceDraftListSchema, (input, sender) => service.drafts(sender, input))
  handle('billing:get-draft', academicIdSchema, ({ id }, sender) => service.getDraft(sender, id))
  handle('billing:save-draft', invoiceDraftSaveSchema, (input, sender) =>
    service.saveDraft(sender, input),
  )
  handle('billing:cancel-draft', invoiceCancelSchema, (input, sender) =>
    service.cancelDraft(sender, input),
  )
  handle('billing:fees', feeListSchema, (input, sender) => service.fees(sender, input))
  handle('billing:save-fee', feeSaveSchema, (input, sender) => service.saveFee(sender, input))
  handle('billing:students', listSchema, (input, sender) => service.students(sender, input))
  handle('billing:list', invoiceListSchema, (input, sender) => service.list(sender, input))
  handle('billing:get', academicIdSchema, ({ id }, sender) => service.get(sender, id))
  handle('billing:preview', invoiceDraftSchema, (input, sender) => service.preview(sender, input))
  handle('billing:issue', invoiceIssueSchema, (input, sender) => service.issue(sender, input))
  handle('billing:cancel', invoiceCancelSchema, (input, sender) => service.cancel(sender, input))
}
