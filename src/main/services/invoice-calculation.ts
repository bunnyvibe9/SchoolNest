import { Decimal } from 'decimal.js'
import { assertRule } from './academic-rules'
import type { InvoiceDraftInput } from '../../shared/schemas/billing'
const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP })
export function invoiceAmounts(items: InvoiceDraftInput['items'], discount: string) {
  const amounts = items.map((row) => new D(row.quantity).times(row.unitPrice).toDecimalPlaces(2))
  const subtotal = amounts.reduce((sum, row) => sum.plus(row), new D(0))
  assertRule(subtotal.lte('999999999.99'), 'ยอดรวมต้องไม่เกิน 999,999,999.99 บาท')
  assertRule(new D(discount).gte(0) && subtotal.gte(discount), 'ส่วนลดต้องไม่เกินยอดรวม')
  return {
    amounts: amounts.map((row) => row.toFixed(2)),
    subtotal: subtotal.toFixed(2),
    discount: new D(discount).toFixed(2),
    total: subtotal.minus(discount).toFixed(2),
  }
}
