export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'DATABASE_BUSY'
  | 'IO_ERROR'
  | 'INTERNAL_ERROR'
export type AppResult<T> =
  { success: true; data: T } | { success: false; error: { code: ErrorCode; message: string } }
