import { dialog, type BrowserWindow } from 'electron'
import { basename, extname } from 'node:path'
import { createHash } from 'node:crypto'
import type { IpcRegistrar } from './register'
import type { ExportService } from '../services/export.service'
import { exportSchema, type ExportResult } from '../../shared/schemas/export'
import { encodeExport, publishExport } from '../services/export-file'
import { AppError } from '../utils/errors'
import { schoolDate } from '../services/enrollment-rules'
export function registerExportIpc(
  handle: IpcRegistrar,
  window: BrowserWindow,
  service: ExportService,
) {
  let busy = false
  handle('export:save', exportSchema, async (input, sender): Promise<ExportResult> => {
    if (busy) throw new AppError('CONFLICT', 'กำลังส่งออก กรุณารอให้เสร็จก่อน')
    busy = true
    try {
      const initial = service.authorize(sender, input)
      const selected = await dialog.showSaveDialog(window, {
        title: 'ส่งออกข้อมูลโรงเรียน',
        defaultPath: `school-${input.kind}-${schoolDate()}.${input.format}`,
        filters: [{ name: input.format.toUpperCase(), extensions: [input.format] }],
      })
      if (selected.canceled || !selected.filePath) return { cancelled: true }
      if (extname(selected.filePath).toLowerCase() !== `.${input.format}`)
        throw new AppError('VALIDATION_ERROR', 'นามสกุลไฟล์ไม่ตรงกับรูปแบบที่เลือก')
      const prepared = service.prepare(sender, input),
        fingerprint = (value: unknown) =>
          createHash('sha256').update(JSON.stringify(value)).digest('hex'),
        original = fingerprint(prepared)
      if (JSON.stringify(prepared.scope) !== JSON.stringify(initial))
        throw new AppError('FORBIDDEN', 'สิทธิ์หรือผู้ใช้เปลี่ยนระหว่างเลือกไฟล์')
      const data = await encodeExport(prepared.table, input.format)
      if (window.isDestroyed() || window.webContents.isDestroyed())
        throw new AppError('FORBIDDEN', 'หน้าต่างถูกปิดแล้ว')
      if (fingerprint(service.prepare(sender, input)) !== original)
        throw new AppError('CONFLICT', 'ข้อมูลหรือสิทธิ์เปลี่ยนระหว่างส่งออก กรุณาลองใหม่')
      // Intent audit precedes filesystem publication; a failed write is not logged as a success.
      service.audit(prepared.scope, input, prepared.table.rows.length)
      publishExport(selected.filePath, data)
      return {
        cancelled: false,
        rows: prepared.table.rows.length,
        fileName: basename(selected.filePath),
      }
    } finally {
      busy = false
    }
  })
}
