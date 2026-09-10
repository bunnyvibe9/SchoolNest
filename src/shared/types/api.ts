import type { AppResult } from './result'
import type { LoginInput, SetupInput } from '../schemas/setup'
export interface SessionUser {
  id: string
  username: string
  schoolId: string
  permissions: string[]
}
export interface SystemStatus {
  initialized: boolean
  schoolName: string | null
  academicYear: string | null
  semester: string | null
  version: string
}
export interface SchoolApi {
  system: { status(): Promise<AppResult<SystemStatus>> }
  setup: { complete(data: SetupInput): Promise<AppResult<null>> }
  auth: {
    login(data: LoginInput): Promise<AppResult<SessionUser>>
    current(): Promise<AppResult<SessionUser | null>>
    logout(): Promise<AppResult<null>>
  }
}
