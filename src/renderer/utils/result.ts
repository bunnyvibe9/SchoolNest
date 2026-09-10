import type { AppResult } from '../../shared/types/result'
export function unwrap<T>(result: AppResult<T>): T {
  if (!result.success) throw new Error(result.error.message)
  return result.data
}
export function message(error: unknown) {
  return error instanceof Error ? error.message : 'ไม่สามารถทำรายการได้ กรุณาลองอีกครั้ง'
}
