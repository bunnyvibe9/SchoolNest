import type Database from 'better-sqlite3'
import { BackupPolicyRepository } from '../repositories/backup-policy.repository'
import { backupPolicySchema, type BackupPolicyInput } from '../../shared/schemas/backup-policy'
import { mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { SchoolDatabase } from '../database/database'
import { createSnapshot, localSnapshotFiles, type SnapshotFiles } from '../database/backup'
import { SystemRepository } from '../repositories/system.repository'
import { AuditRepository } from '../repositories/audit.repository'
import type { AuthService } from './auth.service'
import { schoolDate } from './enrollment-rules'
import { AppError } from '../utils/errors'
import type { BackupFile, BackupStatus } from '../../shared/types/backup'

const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}'
const pattern = new RegExp(
  `^(auto-\\d{4}-\\d{2}-\\d{2}|manual|pre-migration)-(-?\\d{1,16})-${uuid}\\.db$`,
)
export class BackupService {
  private job?: Promise<unknown>
  private timer?: NodeJS.Timeout
  private checkedDaily?: string
  private automaticError = false
  private retentionError = false
  constructor(
    private readonly db: SchoolDatabase,
    private readonly source: Database.Database,
    private readonly auth: AuthService,
    private readonly folder: string,
    private readonly log: (event: string, error?: unknown) => void,
    private readonly snapshotFiles: SnapshotFiles = localSnapshotFiles,
  ) {}
  get busy() {
    return !!this.job
  }
  async whenIdle() {
    try {
      await this.job
    } catch {
      /* The caller already reports the failure. */
    }
  }
  private schoolId() {
    const repository = new SystemRepository(this.db),
      ids = repository.schoolIds()
    if (!repository.isInitialized() || ids.length !== 1)
      throw new AppError('CONFLICT', 'ฐานข้อมูลต้องตั้งค่าโรงเรียนเดียวก่อนสำรอง')
    return ids[0]!
  }
  private authorize(sender: number) {
    const { user } = this.auth.authorize(sender, 'backup.create')
    if (this.schoolId() !== user.schoolId)
      throw new AppError('FORBIDDEN', 'โรงเรียนไม่ตรงกับฐานข้อมูล')
    return user
  }
  private files(): BackupFile[] {
    mkdirSync(this.folder, { recursive: true, mode: 0o700 })
    // ponytail: scan the managed folder; index metadata if manual snapshot volume becomes slow.
    return readdirSync(this.folder, { withFileTypes: true })
      .flatMap((entry) => {
        const match = pattern.exec(entry.name)
        if (!entry.isFile() || !match) return []
        const created = new Date(Number(match[2]))
        if (!Number.isFinite(created.getTime())) return []
        const info = statSync(join(this.folder, entry.name))
        return [
          {
            fileName: entry.name,
            kind: (match[1]!.startsWith('auto-') ? 'automatic' : match[1]) as BackupFile['kind'],
            createdAt: created.toISOString(),
            bytes: info.size,
          },
        ]
      })
      .sort(
        (a, b) => b.createdAt.localeCompare(a.createdAt) || b.fileName.localeCompare(a.fileName),
      )
  }
  status(sender: number): BackupStatus {
    this.authorize(sender)
    const files = this.files()
    return {
      busy: this.busy,
      policy: new BackupPolicyRepository(this.db).get(),
      canManagePolicy: this.auth.canGrant(sender, 'settings.manage', 'school'),
      files: files.slice(0, 50),
      total: files.length,
      automaticError: this.automaticError,
      retentionError: this.retentionError,
    }
  }
  savePolicy(sender: number, raw: BackupPolicyInput) {
    const user = this.authorize(sender)
    this.auth.authorize(sender, 'settings.manage')
    const input = backupPolicySchema.parse(raw)
    if (this.busy)
      throw new AppError('CONFLICT', 'กรุณารอให้การสำรองที่กำลังทำอยู่เสร็จก่อนเปลี่ยนตั้งค่า')
    return this.db.transaction(
      (tx) => {
        const repository = new BackupPolicyRepository(tx)
        const previous = repository.get()
        if (previous.updatedAt !== input.expectedUpdatedAt)
          throw new AppError('CONFLICT', 'ตั้งค่าถูกแก้ไขแล้ว กรุณาโหลดสถานะใหม่')
        const result = repository.save(input.enabled)
        new AuditRepository(tx).append(
          user.id,
          'backup.policy.update',
          'school',
          user.schoolId,
          { enabled: previous.enabled, invalid: previous.invalid },
          { enabled: result.enabled },
        )
        return result
      },
      { behavior: 'immediate' },
    )
  }
  directory(sender: number) {
    this.authorize(sender)
    mkdirSync(this.folder, { recursive: true, mode: 0o700 })
    return this.folder
  }
  private async exclusive<T>(operation: () => Promise<T>): Promise<T> {
    if (this.job) throw new AppError('CONFLICT', 'กำลังสำรองข้อมูล กรุณารอให้เสร็จ')
    const job = Promise.resolve().then(operation)
    this.job = job
    try {
      return await job
    } finally {
      this.job = undefined
    }
  }
  private async create(
    kind: 'automatic' | 'manual',
    schoolId: string,
    beforePublish: (fileName: string) => void,
  ) {
    const fileName = `${kind === 'automatic' ? `auto-${schoolDate()}` : 'manual'}-${Date.now()}-${randomUUID()}.db`
    await createSnapshot(
      this.source,
      join(this.folder, fileName),
      () => {
        if (this.schoolId() !== schoolId)
          throw new AppError('CONFLICT', 'โรงเรียนเปลี่ยนระหว่างสำรอง')
        beforePublish(fileName)
      },
      schoolId,
      this.snapshotFiles.finalize,
    )
    return {
      fileName,
      kind,
      createdAt: new Date(Number(pattern.exec(fileName)![2])).toISOString(),
      bytes: statSync(join(this.folder, fileName)).size,
    }
  }
  manual(sender: number) {
    const user = this.authorize(sender)
    return this.exclusive(() =>
      this.create('manual', user.schoolId, (fileName) => {
        const current = this.authorize(sender)
        if (current.id !== user.id) throw new AppError('FORBIDDEN', 'ผู้ใช้เปลี่ยนระหว่างสำรอง')
        new AuditRepository(this.db).append(
          user.id,
          'backup.request',
          'school',
          user.schoolId,
          null,
          { kind: 'manual', fileName },
        )
      }),
    )
  }
  private prune(keep: string) {
    try {
      const old = this.files().filter((item) => item.kind === 'automatic' && item.fileName !== keep)
      for (const item of old.slice(29)) unlinkSync(join(this.folder, item.fileName))
      this.retentionError = false
    } catch (error) {
      this.retentionError = true
      this.log('backup.retention-failed', error)
    }
  }
  async daily() {
    if (this.busy || !new SystemRepository(this.db).isInitialized()) return
    return this.exclusive(() => this.checkDaily())
  }
  private async checkDaily() {
    try {
      if (!new BackupPolicyRepository(this.db).get().enabled) return
      const schoolId = this.schoolId(),
        prefix = `auto-${schoolDate()}-`
      const today = this.files().filter((file) => file.fileName.startsWith(prefix))
      for (const file of today) {
        if (this.checkedDaily === file.fileName) {
          this.automaticError = false
          this.prune(file.fileName)
          return
        }
        try {
          await this.snapshotFiles.verify(join(this.folder, file.fileName), schoolId)
        } catch (error) {
          // A helper failure is not corruption and must not trigger replacement/pruning.
          if (
            typeof error === 'object' &&
            error &&
            'code' in error &&
            String(error.code).startsWith('RESTORE_WORKER_')
          )
            throw error
          continue
        }
        if (this.schoolId() !== schoolId)
          throw new AppError('CONFLICT', 'โรงเรียนเปลี่ยนระหว่างสำรอง')
        this.checkedDaily = file.fileName
        this.automaticError = false
        this.prune(file.fileName)
        return
      }
      const file = await this.create('automatic', schoolId, (fileName) => {
        new AuditRepository(this.db).append(null, 'backup.request', 'school', schoolId, null, {
          kind: 'automatic',
          fileName,
        })
      })
      this.checkedDaily = file.fileName
      this.automaticError = false
      // Always keep this publication, even if the OS clock moved backwards.
      this.prune(file.fileName)
    } catch (error) {
      this.automaticError = true
      throw error
    }
  }
  start() {
    if (this.timer) return
    const tick = () => {
      void this.daily().catch((error) => this.log('backup.automatic-failed', error))
    }
    tick()
    this.timer = setInterval(tick, 60_000).unref()
  }
  stop() {
    clearInterval(this.timer)
    this.timer = undefined
  }
}
