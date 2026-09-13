import { rmSync } from 'node:fs'
import { basename, join } from 'node:path'
import { performance } from 'node:perf_hooks'
import { openDatabase } from '../database/database'
import { createSnapshot, localSnapshotFiles, type SnapshotFiles } from '../database/backup'
import {
  fileDigest,
  restoreFolder,
  type stageRestore,
  type StagedRestore,
} from '../database/restore-stage'
import { readRestoreJournal, recordRestoreIntent } from '../database/restore-journal'
import { SystemRepository } from '../repositories/system.repository'
import { AuditRepository } from '../repositories/audit.repository'
import { IpcMaintenance } from '../ipc/maintenance'
import { AppError } from '../utils/errors'
import type { AuthService } from './auth.service'
import type { BackupService } from './backup.service'
import {
  restoreCommitSchema,
  restoreTokenSchema,
  type RestorePreview,
} from '../../shared/schemas/restore'

type Ticket = {
  sender: number
  userId: string
  schoolId: string
  generation: number
  session: object
}
export class RestoreService {
  private generation = 0
  private timer?: NodeJS.Timeout
  private job?: Promise<unknown>
  private consuming = false
  private closed = false
  private pending?: {
    ticket: Ticket
    staged: StagedRestore
    deadline: number
    preview: RestorePreview
  }
  constructor(
    private readonly connection: ReturnType<typeof openDatabase>,
    private readonly auth: AuthService,
    private readonly backups: BackupService,
    private readonly maintenance: IpcMaintenance,
    private readonly root: string,
    private readonly migrations: string,
    private readonly log: (event: string, error?: unknown) => void,
    private readonly stage: typeof stageRestore,
    private readonly snapshotFiles: SnapshotFiles = localSnapshotFiles,
    private readonly recordIntent: typeof recordRestoreIntent = recordRestoreIntent,
  ) {}
  get busy() {
    return !!this.job
  }
  get restartRequired() {
    return this.closed
  }
  async whenIdle() {
    try {
      await this.job
    } catch {
      /* Reported by the initiating request. */
    }
  }
  private available() {
    if (this.busy || this.closed)
      throw new AppError('CONFLICT', 'กำลังกู้คืนข้อมูลหรือรอเปิดแอปใหม่')
  }
  private async run<T>(operation: () => Promise<T>): Promise<T> {
    this.available()
    const job = Promise.resolve().then(operation)
    this.job = job
    try {
      return await job
    } finally {
      this.job = undefined
    }
  }
  private authorize(sender: number): Ticket {
    const { user } = this.auth.authorize(sender, 'backup.restore')
    const system = new SystemRepository(this.connection.db),
      ids = system.schoolIds()
    if (!system.isInitialized() || ids.length !== 1 || ids[0] !== user.schoolId)
      throw new AppError('FORBIDDEN', 'ต้องเป็นฐานข้อมูลของโรงเรียนปัจจุบันที่ตั้งค่าแล้ว')
    return {
      sender,
      userId: user.id,
      schoolId: user.schoolId,
      generation: this.generation,
      session: this.auth.sessionIdentity(sender),
    }
  }
  private check(sender: number, ticket: Ticket) {
    const current = this.authorize(sender)
    if (
      current.sender !== ticket.sender ||
      current.userId !== ticket.userId ||
      current.schoolId !== ticket.schoolId ||
      current.generation !== ticket.generation ||
      current.session !== ticket.session
    )
      throw new AppError('FORBIDDEN', 'ผู้ใช้หรือสิทธิ์เปลี่ยน กรุณาเลือกไฟล์ใหม่')
  }
  private remove(staged: StagedRestore) {
    try {
      rmSync(restoreFolder(this.root, staged.id), { recursive: true, force: true })
    } catch (error) {
      this.log('restore.cleanup-failed', error)
    }
  }
  clear() {
    this.generation++
    clearTimeout(this.timer)
    this.timer = undefined
    // Once closing starts, recovery files belong to the durable journal, never to preview cleanup.
    if (this.consuming || this.closed) return
    const pending = this.pending
    this.pending = undefined
    if (pending) this.remove(pending.staged)
  }
  begin(sender: number) {
    this.available()
    this.authorize(sender)
    this.clear()
    return this.authorize(sender)
  }
  prepare(sender: number, ticket: Ticket, sourceFile: string): Promise<RestorePreview> {
    return this.run(async () => {
      this.check(sender, ticket)
      const staged = await this.stage(sourceFile, this.root, this.migrations, ticket.schoolId)
      try {
        this.check(sender, ticket)
        const preview = {
          token: staged.id,
          fileName: basename(sourceFile),
          expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
          sourceMigrations: staged.sourceMigrations,
          migrations: staged.migrations,
        }
        // A ticket is consumed by staging; it cannot publish another preview without begin().
        this.generation++
        this.pending = {
          ticket: { ...ticket, generation: this.generation },
          staged,
          deadline: performance.now() + 15 * 60_000,
          preview,
        }
        this.timer = setTimeout(() => this.clear(), 15 * 60_000).unref()
        return { ...preview }
      } catch (error) {
        this.remove(staged)
        throw error
      }
    })
  }
  private selected(sender: number, token: string) {
    const pending = this.pending
    if (!pending || pending.preview.token !== token || performance.now() > pending.deadline)
      throw new AppError('CONFLICT', 'ตัวอย่างหมดอายุหรือถูกใช้แล้ว กรุณาเลือกไฟล์ใหม่')
    this.check(sender, pending.ticket)
    return pending
  }
  review(sender: number, raw: { token: string }): RestorePreview {
    this.available()
    return { ...this.selected(sender, restoreTokenSchema.parse(raw).token).preview }
  }
  latest(sender: number) {
    const ticket = this.authorize(sender),
      journal = readRestoreJournal(this.root)
    return journal?.schoolId === ticket.schoolId ? { id: journal.id, phase: journal.phase } : null
  }
  async safety(sender: number) {
    return this.run(async () => {
      const ticket = this.authorize(sender),
        journal = readRestoreJournal(this.root)
      if (!journal || journal.schoolId !== ticket.schoolId)
        throw new AppError('CONFLICT', 'ไม่พบชุดกู้คืนของโรงเรียนนี้')
      const path = join(restoreFolder(this.root, journal.id), 'safety.db')
      if ((await fileDigest(path)) !== journal.safety)
        throw new AppError(
          'CONFLICT',
          'สำเนาก่อนกู้คืนเปลี่ยนหรือเสียหาย กรุณาเก็บไฟล์และติดต่อผู้ดูแล',
        )
      this.check(sender, ticket)
      await this.snapshotFiles.verify(path, ticket.schoolId)
      this.check(sender, ticket)
      return path
    })
  }
  discard(sender: number, raw: { token: string }) {
    this.available()
    this.selected(sender, restoreTokenSchema.parse(raw).token)
    this.clear()
  }
  commit(sender: number, raw: { token: string; password: string; confirmed: true }) {
    return this.run(async () => {
      const input = restoreCommitSchema.parse(raw),
        pending = this.selected(sender, input.token)
      await this.auth.reauthenticateRestore(sender, input.password)
      this.selected(sender, input.token)
      const release = await this.maintenance.drain()
      this.consuming = true
      clearTimeout(this.timer)
      this.timer = undefined
      this.backups.stop()
      try {
        await this.backups.whenIdle()
        this.selected(sender, input.token)
        const folder = restoreFolder(this.root, pending.staged.id),
          candidateFile = join(folder, 'candidate.db')
        if ((await fileDigest(candidateFile)) !== pending.staged.digest)
          throw new AppError('CONFLICT', 'ไฟล์ตัวอย่างเปลี่ยน กรุณาเลือกไฟล์ใหม่')
        this.selected(sender, input.token)
        await this.snapshotFiles.verify(candidateFile, pending.ticket.schoolId)
        this.selected(sender, input.token)
        const candidate = openDatabase(candidateFile, this.migrations)
        try {
          new AuditRepository(candidate.db).append(
            null,
            'restore.prepared',
            'school',
            pending.ticket.schoolId,
            null,
            { restoreId: pending.staged.id, requestedBy: pending.ticket.userId },
          )
        } finally {
          candidate.close()
        }
        await this.snapshotFiles.finalize(candidateFile, pending.ticket.schoolId)
        this.selected(sender, input.token)
        pending.staged.digest = await fileDigest(candidateFile)
        this.selected(sender, input.token)
        new AuditRepository(this.connection.db).append(
          pending.ticket.userId,
          'restore.request',
          'school',
          pending.ticket.schoolId,
          null,
          {
            restoreId: pending.staged.id,
            fileName: pending.preview.fileName,
            digest: pending.staged.digest,
          },
        )
        await createSnapshot(
          this.connection.sqlite,
          join(folder, 'safety.db'),
          () => {
            this.selected(sender, input.token)
          },
          pending.ticket.schoolId,
          this.snapshotFiles.finalize,
        )
        this.selected(sender, input.token)
        // From here every exit must restart, including a failed close or failed journal publication.
        this.closed = true
        this.auth.clear()
        this.connection.close()
        await this.recordIntent(this.root, pending.staged)
        this.pending = undefined
        return { restartRequired: true as const }
      } catch (error) {
        if (!this.closed) {
          this.consuming = false
          try {
            this.clear()
          } finally {
            release()
            this.backups.start()
          }
        }
        throw error
      } finally {
        this.consuming = false
      }
    })
  }
}
