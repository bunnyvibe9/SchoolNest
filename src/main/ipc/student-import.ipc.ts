import { dialog, type BrowserWindow } from 'electron'
import { basename, extname } from 'node:path'
import { z } from 'zod'
import type { IpcRegistrar } from './register'
import type { StudentImportService } from '../services/student-import.service'
import { importColumns, readStudentImport } from '../services/student-import-file'
import { importPageSchema, importTokenSchema } from '../../shared/schemas/student-import'
import { encodeExport, publishExport } from '../services/export-file'
import { AppError } from '../utils/errors'
export function registerStudentImportIpc(
  handle: IpcRegistrar,
  window: BrowserWindow,
  service: StudentImportService,
) {
  let busy = false
  async function exclusive<T>(operation: () => Promise<T> | T) {
    if (busy) throw new AppError('CONFLICT', 'กำลังตรวจสอบหรือนำเข้า กรุณารอให้เสร็จ')
    busy = true
    try {
      return await operation()
    } finally {
      busy = false
    }
  }
  function checkWindow() {
    if (window.isDestroyed() || window.webContents.isDestroyed())
      throw new AppError('FORBIDDEN', 'หน้าต่างถูกปิดแล้ว')
  }
  handle('student-import:open', z.undefined(), (_, sender) =>
    exclusive(async () => {
      const ticket = service.begin(sender)
      const selected = await dialog.showOpenDialog(window, {
        title: 'เลือกไฟล์นักเรียนเพื่อตรวจสอบ',
        properties: ['openFile'],
        filters: [{ name: 'CSV / XLSX', extensions: ['csv', 'xlsx'] }],
      })
      if (selected.canceled || selected.filePaths.length !== 1) return null
      service.check(sender, ticket)
      const records = await readStudentImport(selected.filePaths[0]!)
      checkWindow()
      return service.stage(sender, ticket, basename(selected.filePaths[0]!), records)
    }),
  )
  handle('student-import:template', z.undefined(), (_, sender) =>
    exclusive(async () => {
      const ticket = service.authorize(sender)
      const selected = await dialog.showSaveDialog(window, {
        title: 'บันทึกแม่แบบนำเข้านักเรียน',
        defaultPath: 'student-import.xlsx',
        filters: [{ name: 'XLSX', extensions: ['xlsx'] }],
      })
      if (selected.canceled || !selected.filePath) return null
      if (extname(selected.filePath).toLowerCase() !== '.xlsx')
        throw new AppError('VALIDATION_ERROR', 'ใช้ไฟล์นามสกุล .xlsx')
      const data = await encodeExport({ columns: importColumns, rows: [] }, 'xlsx', false)
      checkWindow()
      service.check(sender, ticket)
      publishExport(selected.filePath, data)
      return { fileName: basename(selected.filePath) }
    }),
  )
  handle('student-import:page', importPageSchema, (input, sender) => service.page(sender, input))
  handle('student-import:discard', importTokenSchema, (input, sender) =>
    service.discard(sender, input),
  )
  handle('student-import:commit', importTokenSchema, (input, sender) =>
    exclusive(() => service.commit(sender, input)),
  )
}
