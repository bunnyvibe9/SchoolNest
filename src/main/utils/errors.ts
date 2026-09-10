import { ZodError } from 'zod'
import type { AppResult, ErrorCode } from '../../shared/types/result'
export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
  ) {
    super(message)
  }
}
export function publicError(error: unknown): AppResult<never> {
  if (error instanceof AppError)
    return { success: false, error: { code: error.code, message: error.message } }
  if (error instanceof ZodError)
    return {
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'ข้อมูลไม่ถูกต้อง กรุณาตรวจสอบช่องกรอกข้อมูล' },
    }
  const code =
    typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : ''
  if (code.startsWith('SQLITE_CONSTRAINT'))
    return {
      success: false,
      error: {
        code: 'CONFLICT',
        message: 'ข้อมูลซ้ำหรือมีรายการที่เกี่ยวข้อง กรุณาตรวจสอบอีกครั้ง',
      },
    }
  if (code === 'SQLITE_BUSY')
    return {
      success: false,
      error: { code: 'DATABASE_BUSY', message: 'ฐานข้อมูลกำลังทำงาน กรุณาลองอีกครั้ง' },
    }
  return {
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: 'ไม่สามารถทำรายการได้ กรุณาลองอีกครั้งหรือติดต่อผู้ดูแล',
    },
  }
}
