import ExcelJS from 'exceljs'
import { stringify } from 'csv-stringify/sync'
import { openSync, writeFileSync, fsyncSync, closeSync, renameSync, rmSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { ExportTable } from '../repositories/export.repository'
import { AppError } from '../utils/errors'
const limit = 20 * 1024 * 1024
export function spreadsheetText(value: string | number | boolean | null) {
  const text = String(value ?? '')
  // eslint-disable-next-line no-control-regex -- Reject controls forbidden by XLSX/XML.
  if (text.length > 32767 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(text))
    throw new AppError('CONFLICT', 'ข้อมูลมีอักขระควบคุมหรือข้อความยาวเกินข้อจำกัดไฟล์')
  return /^[\s]*[=+\-@]|^[\t\r\n]/.test(text) ? `'${text}` : text
}
export async function encodeExport(table: ExportTable, format: 'csv' | 'xlsx', autoFilter = true) {
  // ponytail: capped at 10k rows/20MiB; move larger exports to a streaming worker when needed.
  if (table.rows.length > 10000) throw new AppError('CONFLICT', 'ผลลัพธ์เกิน 10,000 แถว')
  const rows = [table.columns, ...table.rows].map((row) => row.map(spreadsheetText))
  if (
    rows.reduce((n, row) => n + row.reduce((sum, cell) => sum + Buffer.byteLength(cell), 0), 0) >
    limit
  )
    throw new AppError('CONFLICT', 'ข้อมูลส่งออกเกิน 20 MB')
  let result: Buffer
  if (format === 'csv')
    result = Buffer.from(stringify(rows, { bom: true, quoted: true, record_delimiter: '\r\n' }))
  else {
    const book = new ExcelJS.Workbook(),
      sheet = book.addWorksheet('Data', { views: [{ state: 'frozen', ySplit: 1 }] })
    sheet.addRows(rows)
    sheet.columns.forEach((column) => {
      column.numFmt = '@'
      column.width = 24
    })
    sheet.getRow(1).font = { bold: true }
    if (autoFilter)
      sheet.autoFilter = {
        from: { row: 1, column: 1 },
        to: { row: 1, column: table.columns.length },
      }
    result = Buffer.from(await book.xlsx.writeBuffer())
  }
  if (result.length > limit) throw new AppError('CONFLICT', 'ไฟล์ส่งออกเกิน 20 MB')
  return result
}
export function publishExport(filename: string, data: Buffer) {
  const temporary = join(dirname(filename), `.school-export-${randomUUID()}.tmp`)
  let fd: number | undefined
  let created = false
  try {
    fd = openSync(temporary, 'wx', 0o600)
    created = true
    writeFileSync(fd, data)
    fsyncSync(fd)
    closeSync(fd)
    fd = undefined
    renameSync(temporary, filename)
  } finally {
    if (fd !== undefined) closeSync(fd)
    if (created) rmSync(temporary, { force: true })
  }
}
