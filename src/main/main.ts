import {
  stageRestoreInUtility,
  snapshotFilesInUtility,
  recordRestoreIntentInUtility,
} from './database/restore-process'
import { assertDisasterRecoveryReady } from './database/disaster-recovery'
import { passwordWork } from './utils/password-work'
import { recoverOfflineRestore } from './database/restore-journal'
import { AppearanceService } from './services/appearance.service'
import { AuditService } from './services/audit.service'
import { RestoreService } from './services/restore.service'
import { BackupService } from './services/backup.service'
import { StudentImportService } from './services/student-import.service'
import { ExportService } from './services/export.service'
import { DashboardService } from './services/dashboard.service'
import { PaymentService } from './services/payment.service'
import { BillingService } from './services/billing.service'
import { GradingService } from './services/grading.service'
import { ScoresService } from './services/scores.service'
import { AssessmentService } from './services/assessment.service'
import { AttendanceService } from './services/attendance.service'
import { TimetableService } from './services/timetable.service'
import { app, BrowserWindow, dialog, protocol } from 'electron'
import { join, resolve } from 'node:path'
import { profilePath } from './profile-path'
import { openDatabase } from './database/database'
import { backupBeforeMigration } from './database/prepare'
import { registerAppProtocol, secureWindow, windowSecurity } from './security'
import { createLogger } from './utils/logger'
import { AuthRepository } from './repositories/auth.repository'
import { SystemRepository } from './repositories/system.repository'
import { SystemService } from './services/system.service'
import { AuthService } from './services/auth.service'
import { SetupService } from './services/setup.service'
import { registerIpc } from './ipc/register'
import { IpcMaintenance } from './ipc/maintenance'
import { SchoolService } from './services/school.service'
import { UserService } from './services/user.service'
import { RoleService } from './services/role.service'
import { StudentService } from './services/student.service'
import { EnrollmentService } from './services/enrollment.service'
import { AcademicService } from './services/academic.service'

app.setName('SchoolNest')
app.setAppUserModelId('th.schoolmanager.desktop')
// Set the stable profile before single-instance locking; packaged builds ignore test overrides.
app.setPath(
  'userData',
  profilePath(app.isPackaged, app.getPath('appData'), process.env.SCHOOL_TEST_USER_DATA),
)
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
])

let database: ReturnType<typeof openDatabase> | undefined
let window: BrowserWindow | undefined
let cleanupIpc: (() => void) | undefined
let auth: AuthService | undefined
let backups: BackupService | undefined
let restores: RestoreService | undefined
let relaunchScheduled = false
let waitingForJobs = false
let maintenance: IpcMaintenance | undefined
let drainingShutdown = false,
  shutdownReady = false
function waitForJobs(event: Electron.Event) {
  if (!backups?.busy && !restores?.busy) return false
  event.preventDefault()
  if (!waitingForJobs) {
    waitingForJobs = true
    void Promise.all([backups?.whenIdle(), restores?.whenIdle()]).then(() => {
      waitingForJobs = false
      setImmediate(() => app.quit())
    })
  }
  return true
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore()
    window?.focus()
  })
  app
    .whenReady()
    .then(async () => {
      const log = createLogger(join(app.getPath('userData'), 'logs'))
      try {
        const filename = join(app.getPath('userData'), 'school.db')
        const migrations = app.isPackaged
          ? join(process.resourcesPath, 'migrations')
          : resolve('src/main/database/migrations')
        assertDisasterRecoveryReady(app.getPath('userData'), false)
        // An already-authorized restore may have moved the primary before an interruption.
        await recoverOfflineRestore(app.getPath('userData'))
        assertDisasterRecoveryReady(app.getPath('userData'))
        await backupBeforeMigration(filename, migrations, join(app.getPath('userData'), 'backups'))
        database = openDatabase(filename, migrations)
        auth = new AuthService(new AuthRepository(database.db))
        backups = new BackupService(
          database.db,
          database.sqlite,
          auth,
          join(app.getPath('userData'), 'backups'),
          log,
          snapshotFilesInUtility,
        )
        maintenance = new IpcMaintenance()
        restores = new RestoreService(
          database,
          auth,
          backups,
          maintenance,
          app.getPath('userData'),
          migrations,
          log,
          stageRestoreInUtility,
          snapshotFilesInUtility,
          recordRestoreIntentInUtility,
        )
        const services = {
          appearance: new AppearanceService(database.db, auth),
          audit: new AuditService(database.db, auth),
          maintenance,
          restores,
          auth,
          backups,
          imports: new StudentImportService(database.db, auth),
          exports: new ExportService(database.db, auth),
          dashboard: new DashboardService(database.db, auth),
          payments: new PaymentService(database.db, auth),
          billing: new BillingService(database.db, auth),
          grading: new GradingService(database.db, auth),
          scores: new ScoresService(database.db, auth),
          assessments: new AssessmentService(database.db, auth),
          attendance: new AttendanceService(database.db, auth),
          timetable: new TimetableService(database.db, auth),
          academics: new AcademicService(database.db, auth),
          students: new StudentService(database.db, auth),
          enrollments: new EnrollmentService(database.db, auth),
          school: new SchoolService(database.db, auth),
          users: new UserService(database.db, auth),
          roles: new RoleService(database.db, auth),
          setup: new SetupService(database.db),
          system: new SystemService(new SystemRepository(database.db), app.getVersion()),
        }
        const devUrl = !app.isPackaged ? process.env.ELECTRON_RENDERER_URL : undefined
        const origin = devUrl ? new URL(devUrl).origin : 'app://school'
        if (!devUrl) registerAppProtocol(join(__dirname, '../renderer'))
        const icon = app.isPackaged
          ? join(process.resourcesPath, 'icon.png')
          : resolve('build/icon.png')
        if (process.platform === 'darwin') app.dock?.setIcon(icon)
        window = new BrowserWindow({
          icon,
          width: 1440,
          height: 900,
          minWidth: 1280,
          minHeight: 720,
          show: false,
          backgroundColor: '#ffffff',
          title: 'SchoolNest',
          autoHideMenuBar: true,
          webPreferences: {
            ...windowSecurity,
            preload: join(__dirname, '../preload/index.cjs'),
            devTools: !app.isPackaged,
          },
        })
        secureWindow(window)
        window.webContents.on('will-prevent-unload', (event) => {
          if (restores?.restartRequired) {
            event.preventDefault()
            return
          }
          if (!window) return
          const choice = dialog.showMessageBoxSync(window, {
            type: 'question',
            buttons: ['กลับไปบันทึก', 'ปิดโดยไม่บันทึก'],
            defaultId: 0,
            cancelId: 0,
            message: 'มีข้อมูลที่ยังไม่ได้บันทึก',
            detail: 'ต้องการปิดและทิ้งการแก้ไขหรือไม่?',
          })
          if (choice === 1) event.preventDefault()
        })
        cleanupIpc = registerIpc(window, origin, services, log)
        window.once('ready-to-show', () => window?.show())
        window.webContents.on('dom-ready', () => {
          services.imports.clear()
          services.restores.clear()
        })
        window.webContents.on('render-process-gone', () => {
          services.imports.clear()
          services.restores.clear()
          auth?.clear()
          log('renderer-exited')
        })
        window.on('closed', () => {
          services.imports.clear()
          services.restores.clear()
          auth?.clear()
          cleanupIpc?.()
          window = undefined
        })
        await window.loadURL(devUrl ?? 'app://school/index.html')
        log('application-ready')
        backups.start()
      } catch (error) {
        log('startup-failed', error)
        dialog.showErrorBox(
          'ไม่สามารถเปิด SchoolNest',
          'ฐานข้อมูลหรือไฟล์แอปไม่พร้อมใช้งาน ข้อมูลเดิมไม่ได้ถูกลบ กรุณาติดต่อผู้ดูแลและตรวจสอบ logs ก่อนลองอีกครั้ง',
        )
        app.quit()
      }
    })
    .catch(() => app.quit())
  app.on('window-all-closed', () => app.quit())
  app.on('before-quit', waitForJobs)
  app.on('will-quit', (event) => {
    if (waitForJobs(event)) return
    backups?.stop()
    if (!shutdownReady) {
      event.preventDefault()
      if (!drainingShutdown) {
        drainingShutdown = true
        void Promise.resolve(maintenance?.shutdown())
          .then(() => passwordWork.whenIdle())
          .then(() => {
            shutdownReady = true
            // Leave Electron's will-quit stack before issuing another quit request.
            setImmediate(() => app.quit())
          })
      }
      return
    }
    restores?.clear()
    if (restores?.restartRequired && !relaunchScheduled) {
      relaunchScheduled = true
      app.relaunch()
    }
    auth?.clear()
    cleanupIpc?.()
    if (database?.sqlite.open) database.close()
  })
}
