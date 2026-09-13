import { AsyncLocalStorage } from 'node:async_hooks'
import { AppError } from '../utils/errors'

/** Tracks returned IPC promises, not detached work or background timers. */
export class IpcMaintenance {
  private context = new AsyncLocalStorage<symbol>()
  private active = new Set<symbol>()
  private owner?: symbol
  private closing = false
  private idle = new Set<() => void>()
  private drained?: () => void
  get locked() {
    return this.closing || this.owner !== undefined
  }
  async run<T>(operation: () => T | Promise<T>): Promise<T> {
    if (this.locked) throw new AppError('CONFLICT', 'ระบบกำลังกู้คืนข้อมูล กรุณารอให้เสร็จ')
    const ticket = Symbol()
    this.active.add(ticket)
    try {
      return await this.context.run(ticket, operation)
    } finally {
      this.active.delete(ticket)
      if (!this.active.size) {
        for (const done of this.idle) done()
        this.idle.clear()
      }
      if (this.owner && this.active.size === (this.active.has(this.owner) ? 1 : 0)) this.drained?.()
    }
  }
  /** Final shutdown: reject new IPC and wait for complete service continuations, not just KDF exit. */
  async shutdown() {
    this.closing = true
    if (this.active.size) await new Promise<void>((resolve) => this.idle.add(resolve))
  }
  async drain(): Promise<() => void> {
    const owner = this.context.getStore()
    if (!owner || !this.active.has(owner) || this.locked)
      throw new AppError('CONFLICT', 'ไม่สามารถเริ่มโหมดกู้คืนจากคำขอนี้')
    this.owner = owner
    if (this.active.size > 1)
      await new Promise<void>((resolve) => {
        this.drained = resolve
      })
    this.drained = undefined
    // A detached continuation must not obtain control after its IPC request has finished.
    if (!this.active.has(owner)) throw new AppError('CONFLICT', 'คำขอกู้คืนสิ้นสุดแล้ว')
    return () => {
      if (this.owner === owner) this.owner = undefined
    }
  }
}
