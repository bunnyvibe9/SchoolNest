import type { AppResult } from './result'
import type { LoginInput, SetupInput } from '../schemas/setup'
import type { SchoolDetails, SchoolUpdateInput } from '../schemas/school'
import type {
  ListInput,
  Page,
  UserSummary,
  UserCreateInput,
  UserUpdateInput,
  RoleDetails,
  RoleSaveInput,
} from '../schemas/user'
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
import type {
  AcademicItem,
  AcademicKind,
  AcademicListInput,
  AcademicReference,
  SaveAcademicInput,
} from '../schemas/academic'
export interface AcademicApi {
  findAll(query: AcademicListInput): Promise<AppResult<Page<AcademicItem>>>
  findById(id: string): Promise<AppResult<AcademicItem>>
  save(input: SaveAcademicInput): Promise<AppResult<AcademicItem>>
}
export interface SchoolApi {
  academics: Record<AcademicKind, AcademicApi> & {
    references(
      query: AcademicListInput & { kind: AcademicKind },
    ): Promise<AppResult<Page<AcademicReference>>>
    reference(kind: AcademicKind, id: string): Promise<AppResult<AcademicReference>>
    gradingSchemes(): Promise<AppResult<{ id: string; name: string }[]>>
  }
  system: { status(): Promise<AppResult<SystemStatus>> }
  setup: { complete(data: SetupInput): Promise<AppResult<null>> }
  school: {
    get(): Promise<AppResult<SchoolDetails>>
    update(data: SchoolUpdateInput): Promise<AppResult<SchoolDetails>>
  }
  users: {
    findAll(query: ListInput): Promise<AppResult<Page<UserSummary>>>
    create(data: UserCreateInput): Promise<AppResult<UserSummary>>
    update(data: UserUpdateInput): Promise<AppResult<UserSummary>>
    resetPassword(data: { id: string; password: string }): Promise<AppResult<null>>
  }
  roles: {
    findAll(): Promise<AppResult<RoleDetails[]>>
    save(data: RoleSaveInput): Promise<AppResult<null>>
  }
  auth: {
    login(data: LoginInput): Promise<AppResult<SessionUser>>
    current(): Promise<AppResult<SessionUser | null>>
    logout(): Promise<AppResult<null>>
  }
}
