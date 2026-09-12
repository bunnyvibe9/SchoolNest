import type {
  PaymentDetails,
  PaymentSummary,
  PaymentCreateInput,
  PaymentListInput,
  PaymentCancelInput,
} from '../schemas/payment'
import type {
  SavedInvoiceDraft,
  InvoiceDraftSummary,
  InvoiceDraftListInput,
  InvoiceDraftSaveInput,
  FeeItem,
  FeeListInput,
  FeeSaveInput,
  InvoiceSummary,
  InvoiceDetails,
  FinanceReport,
  InvoicePreview,
  InvoiceDraftInput,
  InvoiceIssueInput,
  InvoiceListInput,
  InvoiceCancelInput,
} from '../schemas/billing'
import type {
  GradingDetails,
  GradingItem,
  GradingListInput,
  GradingSaveInput,
} from '../schemas/grading'
import type {
  GradeBook,
  GradePreview,
  GradeSnapshot,
  ScoreSheetDetails,
  StudentGradeHistoryInput,
  StudentGradeHistoryItem,
  ScoreSheetCreateInput,
  ScoresSaveInput,
  ScoreSheetCancelInput,
  GradeFinalizeInput,
  GradeReopenInput,
} from '../schemas/scores'
import type {
  AssessmentItem,
  AssessmentListInput,
  AssessmentSaveInput,
} from '../schemas/assessment'
import type {
  AttendanceSummary,
  AttendanceDetails,
  StudentAttendanceInput,
  StudentAttendanceItem,
  AttendanceListInput,
  AttendanceCreateInput,
  AttendanceSaveInput,
  AttendanceTransitionInput,
} from '../schemas/attendance'
import type {
  TimetableExceptionItem,
  TimetableExceptionListInput,
  TimetableExceptionSaveInput,
  TimetableItem,
  TimetableSaveInput,
  TimetableListInput,
} from '../schemas/timetable'
import type {
  GuardianUpdateInput,
  StudentListInput,
  StudentSaveInput,
  StudentSummary,
  StudentDetails,
  EnrollmentCreateInput,
  EnrollmentTransferInput,
  EnrollmentEndInput,
  EnrollmentReopenInput,
  EnrollmentCorrectTransferInput,
  EnrollmentCancelTransferInput,
} from '../schemas/student'
import type { AppResult } from './result'
import type { LoginInput, SetupInput } from '../schemas/setup'
import type { SchoolDetails, SchoolUpdateInput } from '../schemas/school'
import type {
  ListInput,
  Page,
  UserSummary,
  ProfileReferenceInput,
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
  appearance: {
    get(
      input: import('../schemas/appearance').AppearanceOwner,
    ): Promise<AppResult<import('../schemas/appearance').AppearancePreference>>
    save(
      input: import('../schemas/appearance').AppearanceInput,
    ): Promise<AppResult<import('../schemas/appearance').AppearancePreference>>
  }
  audit: {
    list(
      input: import('../schemas/audit').AuditListInput,
    ): Promise<AppResult<Page<import('../schemas/audit').AuditEntry>>>
  }
  restores: {
    open(): Promise<AppResult<import('../schemas/restore').RestorePreview | null>>
    discard(token: string): Promise<AppResult<null>>
    commit(input: {
      token: string
      password: string
      confirmed: true
    }): Promise<AppResult<{ restartRequired: true } | null>>
    latest(): Promise<AppResult<{ id: string; phase: 'prepared' | 'complete' | 'aborted' } | null>>
    revealSafety(): Promise<AppResult<null>>
  }
  backups: {
    savePolicy(
      input: import('../schemas/backup-policy').BackupPolicyInput,
    ): Promise<AppResult<import('../schemas/backup-policy').BackupPolicy>>
    status(): Promise<AppResult<import('./backup').BackupStatus>>
    create(): Promise<AppResult<import('./backup').BackupFile>>
    reveal(): Promise<AppResult<null>>
  }
  imports: {
    open(): Promise<AppResult<import('../schemas/student-import').ImportPreview | null>>
    template(): Promise<AppResult<{ fileName: string } | null>>
    page(input: {
      token: string
      page: number
      errorsOnly: boolean
    }): Promise<AppResult<import('../schemas/student-import').ImportPage>>
    discard(token: string): Promise<AppResult<null>>
    commit(token: string): Promise<AppResult<{ count: number }>>
  }
  exports: {
    save(
      input: import('../schemas/export').ExportInput,
    ): Promise<AppResult<import('../schemas/export').ExportResult>>
  }
  dashboard: { summary(): Promise<AppResult<import('./dashboard').DashboardSummary>> }
  payments: {
    list(input: PaymentListInput): Promise<AppResult<{ items: PaymentSummary[]; total: number }>>
    get(id: string): Promise<AppResult<PaymentDetails>>
    create(input: PaymentCreateInput): Promise<AppResult<PaymentDetails>>
    cancel(input: PaymentCancelInput): Promise<AppResult<PaymentDetails>>
  }
  billing: {
    report(): Promise<AppResult<FinanceReport>>
    drafts(
      input: InvoiceDraftListInput,
    ): Promise<AppResult<{ items: InvoiceDraftSummary[]; total: number }>>
    getDraft(id: string): Promise<AppResult<SavedInvoiceDraft>>
    saveDraft(input: InvoiceDraftSaveInput): Promise<AppResult<SavedInvoiceDraft>>
    cancelDraft(input: InvoiceCancelInput): Promise<AppResult<SavedInvoiceDraft>>
    fees(input: FeeListInput): Promise<AppResult<{ items: FeeItem[]; total: number }>>
    saveFee(input: FeeSaveInput): Promise<AppResult<FeeItem>>
    students(
      input: ListInput,
    ): Promise<AppResult<{ items: { id: string; label: string }[]; total: number }>>
    list(input: InvoiceListInput): Promise<AppResult<{ items: InvoiceSummary[]; total: number }>>
    get(id: string): Promise<AppResult<InvoiceDetails>>
    preview(input: InvoiceDraftInput): Promise<AppResult<InvoicePreview>>
    issue(input: InvoiceIssueInput): Promise<AppResult<InvoiceDetails>>
    cancel(input: InvoiceCancelInput): Promise<AppResult<InvoiceDetails>>
  }
  grading: {
    list(input: GradingListInput): Promise<AppResult<{ items: GradingItem[]; total: number }>>
    get(id: string): Promise<AppResult<GradingDetails>>
    save(input: GradingSaveInput): Promise<AppResult<GradingDetails>>
  }
  scores: {
    studentHistory(
      input: StudentGradeHistoryInput,
    ): Promise<AppResult<{ items: StudentGradeHistoryItem[]; total: number }>>
    book(courseId: string): Promise<AppResult<GradeBook>>
    get(id: string): Promise<AppResult<ScoreSheetDetails>>
    create(input: ScoreSheetCreateInput): Promise<AppResult<ScoreSheetDetails>>
    save(input: ScoresSaveInput): Promise<AppResult<ScoreSheetDetails>>
    cancel(input: ScoreSheetCancelInput): Promise<AppResult<ScoreSheetDetails>>
    preview(courseId: string): Promise<AppResult<GradePreview>>
    finalize(input: GradeFinalizeInput): Promise<AppResult<string>>
    revision(id: string): Promise<AppResult<GradeSnapshot>>
    reopen(input: GradeReopenInput): Promise<AppResult<null>>
  }
  assessments: {
    findAll(
      input: AssessmentListInput,
    ): Promise<AppResult<Page<AssessmentItem> & { activeWeight: string }>>
    findById(id: string): Promise<AppResult<AssessmentItem>>
    save(input: AssessmentSaveInput): Promise<AppResult<AssessmentItem>>
  }
  attendance: {
    history(
      input: StudentAttendanceInput,
    ): Promise<AppResult<{ items: StudentAttendanceItem[]; total: number }>>
    courses(
      input: AttendanceListInput,
    ): Promise<AppResult<{ items: { id: string; label: string }[]; total: number }>>
    findAll(input: AttendanceListInput): Promise<AppResult<Page<AttendanceSummary>>>
    slots(input: AttendanceListInput): Promise<AppResult<Page<{ id: string; label: string }>>>
    findById(id: string): Promise<AppResult<AttendanceDetails>>
    create(input: AttendanceCreateInput): Promise<AppResult<AttendanceDetails>>
    save(input: AttendanceSaveInput): Promise<AppResult<AttendanceDetails>>
    transition(input: AttendanceTransitionInput): Promise<AppResult<AttendanceDetails>>
  }
  timetable: {
    exceptions(
      input: TimetableExceptionListInput,
    ): Promise<AppResult<{ items: TimetableExceptionItem[]; total: number }>>
    saveException(input: TimetableExceptionSaveInput): Promise<AppResult<TimetableExceptionItem>>
    findAll(input: TimetableListInput): Promise<AppResult<Page<TimetableItem>>>
    findById(id: string): Promise<AppResult<TimetableItem>>
    save(input: TimetableSaveInput): Promise<AppResult<TimetableItem>>
  }
  students: {
    updateGuardian(input: GuardianUpdateInput): Promise<AppResult<null>>
    findAll(query: StudentListInput): Promise<AppResult<Page<StudentSummary>>>
    findById(id: string): Promise<AppResult<StudentDetails>>
    save(input: StudentSaveInput): Promise<AppResult<StudentDetails>>
    guardianReferences(
      query: StudentListInput,
    ): Promise<AppResult<Page<{ id: string; label: string }>>>
  }
  enrollments: {
    cancelTransfer(input: EnrollmentCancelTransferInput): Promise<AppResult<null>>
    correctTransfer(input: EnrollmentCorrectTransferInput): Promise<AppResult<null>>
    reopen(input: EnrollmentReopenInput): Promise<AppResult<null>>
    create(input: EnrollmentCreateInput): Promise<AppResult<string>>
    transfer(input: EnrollmentTransferInput): Promise<AppResult<null>>
    end(input: EnrollmentEndInput): Promise<AppResult<null>>
  }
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
    profileReferences(
      query: ProfileReferenceInput,
    ): Promise<AppResult<Page<{ id: string; label: string }>>>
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
