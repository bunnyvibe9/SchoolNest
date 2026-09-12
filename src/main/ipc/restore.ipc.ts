import { app, dialog, shell, type BrowserWindow } from 'electron'
import { z } from 'zod'
import type { IpcRegistrar } from './register'
import type { RestoreService } from '../services/restore.service'
import { restoreCommitSchema, restoreTokenSchema } from '../../shared/schemas/restore'
import { AppError } from '../utils/errors'
export function registerRestoreIpc(
  handle: IpcRegistrar,
  window: BrowserWindow,
  service: RestoreService,
) {
  let busy = false
  function checkWindow() {
    if (window.isDestroyed() || window.webContents.isDestroyed())
      throw new AppError('FORBIDDEN', 'หน้าต่างถูกปิดแล้ว')
  }
  async function exclusive<T>(operation: () => Promise<T>) {
    if (busy) throw new AppError('CONFLICT', 'กำลังตรวจสอบหรือกู้คืน กรุณารอให้เสร็จ')
    busy = true
    try {
      return await operation()
    } finally {
      busy = false
    }
  }
  handle('restore:open', z.undefined(), (_, sender) =>
    exclusive(async () => {
      const ticket = service.begin(sender)
      const selected = await dialog.showOpenDialog(window, {
        title: 'เลือกฐานข้อมูลสำรองเพื่อกู้คืน',
        properties: ['openFile', 'showHiddenFiles'],
        filters: [{ name: 'SQLite backup', extensions: ['db'] }],
      })
      checkWindow()
      if (selected.canceled || selected.filePaths.length !== 1) return null
      try {
        const preview = await service.prepare(sender, ticket, selected.filePaths[0]!)
        checkWindow()
        return preview
      } catch (error) {
        const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : ''
        // A crashed/timed-out helper is not evidence that the selected file is invalid.
        if (code.startsWith('RESTORE_WORKER_')) throw error
        if (code.startsWith('RESTORE_') || code.startsWith('BACKUP_') || code === 'SQLITE_NOTADB')
          throw new AppError(
            'VALIDATION_ERROR',
            'ไฟล์ไม่ผ่านการตรวจสอบรูปแบบ ความสมบูรณ์ โรงเรียน หรือบัญชีผู้ดูแล กรุณาเลือกไฟล์สำรองที่รองรับ',
          )
        throw error
      }
    }),
  )
  handle('restore:discard', restoreTokenSchema, (input, sender) => {
    if (busy) throw new AppError('CONFLICT', 'กำลังตรวจสอบหรือกู้คืน กรุณารอให้เสร็จ')
    service.discard(sender, input)
    return null
  })
  handle('restore:latest', z.undefined(), (_, sender) => service.latest(sender))
  handle('restore:reveal-safety', z.undefined(), async (_, sender) => {
    shell.showItemInFolder(await service.safety(sender))
    return null
  })
  handle('restore:commit', restoreCommitSchema, (input, sender) =>
    exclusive(async () => {
      const preview = service.review(sender, { token: input.token })
      const answer = await dialog.showMessageBox(window, {
        type: 'warning',
        title: 'ยืนยันกู้คืนทั้งโรงเรียน',
        message: 'แทนที่ข้อมูลทั้งหมดและเปิดแอปใหม่?',
        detail: `ไฟล์: ${JSON.stringify(preview.fileName)}\nข้อมูลหลังจุดสำรองจะถูกแทนที่ รวมการเงินและบัญชีผู้ใช้ ต้องใช้รหัสผ่านผู้ดูแลที่อยู่ในไฟล์สำรองหลังเปิดใหม่ ระบบจะเก็บสำเนาข้อมูลปัจจุบันไว้ก่อนแทนที่ ปิดเครื่องมืออื่นที่เปิดฐานข้อมูลก่อนดำเนินการ`,
        buttons: ['กลับไปตรวจสอบ', 'กู้คืนและเปิดแอปใหม่'],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      })
      checkWindow()
      if (answer.response !== 1) return null
      try {
        return await service.commit(sender, input)
      } catch (error) {
        if (service.restartRequired)
          dialog.showErrorBox(
            'ต้องเปิดแอปใหม่เพื่อตรวจสถานะกู้คืน',
            'ยังยืนยันผลกู้คืนไม่ได้ ระบบจะเปิดใหม่และตรวจ journal ก่อนเปิดฐานข้อมูล อย่าลบไฟล์กู้สถานะ หากเปิดไม่ได้ให้ติดต่อผู้ดูแลพร้อมเก็บข้อมูลและ logs ไว้',
          )
        throw error
      } finally {
        if (service.restartRequired) setImmediate(() => app.quit())
      }
    }),
  )
}
