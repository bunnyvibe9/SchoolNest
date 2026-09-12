import { appearanceOwnerSchema, appearanceSaveSchema } from '../../shared/schemas/appearance'
import type { AppearanceService } from '../services/appearance.service'
import { backupPolicySchema } from '../../shared/schemas/backup-policy'
import { auditListSchema } from '../../shared/schemas/audit'
import type { AuditService } from '../services/audit.service'
import { registerRestoreIpc } from './restore.ipc'
import type { RestoreService } from '../services/restore.service'
import type { IpcMaintenance } from './maintenance'
import type { BackupService } from '../services/backup.service'
import { shell } from 'electron'
import { registerStudentImportIpc } from './student-import.ipc'
import type { StudentImportService } from '../services/student-import.service'
import { registerExportIpc } from './export.ipc'
import type { ExportService } from '../services/export.service'
import type { DashboardService } from '../services/dashboard.service'
import { registerPaymentIpc } from './payment.ipc'
import type { PaymentService } from '../services/payment.service'
import { registerBillingIpc } from './billing.ipc'
import type { BillingService } from '../services/billing.service'
import { registerGradingIpc } from './grading.ipc'
import type { GradingService } from '../services/grading.service'
import { registerScoresIpc } from './scores.ipc'
import type { ScoresService } from '../services/scores.service'
import { registerAssessmentIpc } from './assessment.ipc'
import type { AssessmentService } from '../services/assessment.service'
import { registerAttendanceIpc } from './attendance.ipc'
import type { AttendanceService } from '../services/attendance.service'
import { registerTimetableIpc } from './timetable.ipc'
import type { TimetableService } from '../services/timetable.service'
import { ipcMain, type BrowserWindow } from 'electron'
import { z } from 'zod'
import { loginSchema, setupSchema } from '../../shared/schemas/setup'
import type { AppResult } from '../../shared/types/result'
import { AuthService } from '../services/auth.service'
import { SetupService } from '../services/setup.service'
import { SystemService } from '../services/system.service'
import { AppError, publicError } from '../utils/errors'
import type { SchoolService } from '../services/school.service'
import type { UserService } from '../services/user.service'
import type { RoleService } from '../services/role.service'
import { registerSchoolIpc } from './school.ipc'
import { registerUserIpc } from './user.ipc'
import { registerStudentIpc } from './student.ipc'
import type { StudentService } from '../services/student.service'
import type { EnrollmentService } from '../services/enrollment.service'
import { registerAcademicIpc } from './academic.ipc'
import type { AcademicService } from '../services/academic.service'
export type IpcRegistrar = <S extends z.ZodType, T>(
  channel: string,
  schema: S,
  operation: (payload: z.output<S>, senderId: number) => T | Promise<T>,
) => void

export function trustedFrame(url: string, expectedOrigin: string): boolean {
  try {
    const parsed = new URL(url)
    return (
      `${parsed.protocol}//${parsed.host}` === expectedOrigin &&
      parsed.username === '' &&
      parsed.password === ''
    )
  } catch {
    return false
  }
}

export function registerIpc(
  window: BrowserWindow,
  origin: string,
  services: {
    appearance: AppearanceService
    audit: AuditService
    restores: RestoreService
    maintenance: IpcMaintenance
    backups: BackupService
    imports: StudentImportService
    exports: ExportService
    dashboard: DashboardService
    auth: AuthService
    setup: SetupService
    system: SystemService
    school: SchoolService
    users: UserService
    roles: RoleService
    academics: AcademicService
    students: StudentService
    enrollments: EnrollmentService
    timetable: TimetableService
    attendance: AttendanceService
    assessments: AssessmentService
    scores: ScoresService
    grading: GradingService
    billing: BillingService
    payments: PaymentService
  },
  log: (event: string, error?: unknown) => void,
) {
  const channels: string[] = []
  function handle<S extends z.ZodType, T>(
    channel: string,
    schema: S,
    operation: (payload: z.output<S>, senderId: number) => T | Promise<T>,
  ) {
    channels.push(channel)
    ipcMain.handle(channel, async (event, payload: unknown): Promise<AppResult<T>> => {
      try {
        if (
          event.sender !== window.webContents ||
          !event.senderFrame ||
          event.senderFrame !== event.sender.mainFrame ||
          !trustedFrame(event.senderFrame.url, origin)
        )
          throw new AppError('FORBIDDEN', 'ไม่อนุญาตให้เข้าถึงระบบ')
        const data = await services.maintenance.run(() =>
          operation(schema.parse(payload), event.sender.id),
        )
        return { success: true, data }
      } catch (error) {
        log(channel, error)
        return publicError(error)
      }
    })
  }
  handle('appearance:get', appearanceOwnerSchema, (input, sender) =>
    services.appearance.get(sender, input),
  )
  handle('appearance:save', appearanceSaveSchema, (input, sender) =>
    services.appearance.save(sender, input),
  )
  handle('audit:list', auditListSchema, (input, sender) => services.audit.list(sender, input))
  handle('backup:save-policy', backupPolicySchema, (input, sender) =>
    services.backups.savePolicy(sender, input),
  )
  handle('backup:status', z.undefined(), (_, sender) => services.backups.status(sender))
  handle('backup:create', z.undefined(), (_, sender) => services.backups.manual(sender))
  handle('backup:reveal', z.undefined(), (_, sender) => {
    shell.showItemInFolder(services.backups.directory(sender))
    return null
  })
  handle('dashboard:summary', z.undefined(), (_, sender) => services.dashboard.summary(sender))
  handle('system:status', z.undefined(), () => services.system.status())
  handle('setup:complete', setupSchema, async (payload) => {
    await services.setup.complete(payload)
    return null
  })
  handle('auth:login', loginSchema, (payload, senderId) => services.auth.login(senderId, payload))
  handle('auth:current', z.undefined(), (_, senderId) => services.auth.current(senderId))
  handle('auth:logout', z.undefined(), (_, senderId) => {
    services.auth.logout(senderId)
    services.imports.clear()
    services.restores.clear()
    return null
  })
  registerRestoreIpc(handle, window, services.restores)
  registerStudentImportIpc(handle, window, services.imports)
  registerExportIpc(handle, window, services.exports)
  registerPaymentIpc(handle, services.payments)
  registerBillingIpc(handle, services.billing)
  registerGradingIpc(handle, services.grading)
  registerScoresIpc(handle, services.scores)
  registerAssessmentIpc(handle, services.assessments)
  registerAttendanceIpc(handle, services.attendance)
  registerTimetableIpc(handle, services.timetable)
  registerAcademicIpc(handle, services.academics)
  registerStudentIpc(handle, services.students, services.enrollments)
  registerSchoolIpc(handle, services.school)
  registerUserIpc(handle, services.users, services.roles)
  return () => channels.forEach((channel) => ipcMain.removeHandler(channel))
}
