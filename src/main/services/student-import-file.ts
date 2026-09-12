import { open } from 'node:fs/promises'
import { extname } from 'node:path'
import { parse } from 'csv-parse/sync'
import ExcelJS from 'exceljs'
import { fromBuffer, type Entry, type ZipFile } from 'yauzl'
import { SaxesParser } from 'saxes'
import { studentDataSchema } from '../../shared/schemas/student'
import { AppError } from '../utils/errors'

export const importColumns = Object.keys(studentDataSchema.shape)
export const importLimit = 10_000
const maxBytes = 20 * 1024 * 1024
function invalid(message: string): never {
  throw new AppError('VALIDATION_ERROR', message)
}

// Inspect actual decompressed bytes before ExcelJS allocates workbook objects.
async function checkWorkbook(buffer: Buffer) {
  const zip = await new Promise<ZipFile>((resolve, reject) =>
    fromBuffer(buffer, { lazyEntries: true, validateEntrySizes: true }, (error, file) =>
      error ? reject(error) : resolve(file!),
    ),
  )
  let total = 0,
    entries = 0,
    elements = 0
  const names = new Set<string>()
  try {
    await new Promise<void>((resolve, reject) => {
      zip.on('error', reject)
      zip.on('end', resolve)
      zip.on('entry', (entry: Entry) => {
        void (async () => {
          if (
            ++entries > 1000 ||
            names.has(entry.fileName) ||
            entry.isEncrypted() ||
            ![0, 8].includes(entry.compressionMethod) ||
            entry.uncompressedSize > maxBytes ||
            /(?:externalLinks|embeddings|vbaProject|drawings|comments|tables|media)/i.test(
              entry.fileName,
            )
          )
            invalid('โครงสร้าง XLSX ไม่รองรับหรือมีขนาดเกินกำหนด')
          names.add(entry.fileName)
          const stream = await new Promise<import('node:stream').Readable>((resolve, reject) =>
            zip.openReadStream(entry, (error, stream) =>
              error ? reject(error) : resolve(stream!),
            ),
          )
          const xml = /\.(xml|rels)$/i.test(entry.fileName) ? new SaxesParser() : undefined
          let row = 0,
            column = 0,
            textLength = 0,
            columnEnd = 0
          const counts = new Map<string, number>()
          const sheet = /^xl\/worksheets\/[^/]+\.xml$/.test(entry.fileName)
          xml?.on('doctype', () => invalid('ไม่รองรับ DTD ใน XLSX'))
          xml?.on('opentag', (tag) => {
            const name = tag.name.split(':').at(-1),
              a = tag.attributes
            textLength = 0
            const count = (counts.get(name!) ?? 0) + 1
            counts.set(name!, count)
            if (
              ++elements > 800_000 ||
              name === 'r' ||
              (name === 'si' && count > (importLimit + 1) * importColumns.length) ||
              (['xf', 'font', 'fill', 'border', 'numFmt'].includes(name!) && count > 1000)
            )
              invalid('โครงสร้างหรือรูปแบบ XLSX ซับซ้อนเกินกำหนด')
            if (name === 'definedName')
              invalid('ไม่รองรับชื่อช่วงใน XLSX กรุณาใช้แม่แบบข้อมูลเปล่า')
            if (
              name === 'sheet' &&
              (!Number.isInteger(Number(a.sheetId)) ||
                Number(a.sheetId) < 1 ||
                Number(a.sheetId) > 1000 ||
                Object.hasOwn(Object.prototype, String(a.name)))
            )
              invalid('หมายเลขหรือชื่อแผ่นงานไม่ถูกต้อง')
            if (a.TargetMode === 'External') invalid('ไม่รองรับลิงก์ภายนอกใน XLSX')
            if (!sheet) return
            if (a.hidden !== undefined && !['0', 'false'].includes(String(a.hidden).trim()))
              invalid('ไม่รองรับแถวหรือคอลัมน์ที่ซ่อน')
            if (
              [
                'f',
                'formula',
                'mergeCell',
                'dataValidation',
                'tablePart',
                'drawing',
                'legacyDrawing',
                'hyperlink',
              ].includes(name!)
            )
              invalid('ใช้ตารางข้อความเรียบ ไม่รองรับสูตร เซลล์รวม หรือวัตถุเพิ่มเติม')
            if (name === 'row') {
              const next = Number(a.r)
              if (!Number.isInteger(next) || next <= row || next > importLimit + 1)
                invalid('หมายเลขแถว XLSX ไม่ถูกต้องหรือเกิน 10,000 รายการ')
              row = next
              column = 0
            }
            if (name === 'col') {
              const min = Number(a.min),
                max = Number(a.max)
              if (
                !Number.isInteger(min) ||
                !Number.isInteger(max) ||
                min <= columnEnd ||
                max < min ||
                max > 16384
              )
                invalid('ช่วงคอลัมน์ XLSX ไม่ถูกต้อง')
              columnEnd = max
            }
            if (name === 'c') {
              const match = /^([A-Z]+)([1-9]\d*)$/.exec(String(a.r))
              const next =
                match?.[1]?.split('').reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) ?? 0
              if (
                !match ||
                Number(match[2]) !== row ||
                next <= column ||
                next > importColumns.length
              )
                invalid('ตำแหน่งเซลล์ XLSX ไม่ถูกต้องหรือมีคอลัมน์เกินกำหนด')
              column = next
            }
          })
          const checkText = (text: string) => {
            textLength += text.length
            if (textLength > 32767) invalid('ข้อความใน XLSX ยาวเกินกำหนด')
          }
          xml?.on('text', checkText)
          xml?.on('cdata', checkText)
          const decoder = new TextDecoder('utf-8', { fatal: true })
          let size = 0
          try {
            for await (const chunk of stream) {
              size += chunk.length
              total += chunk.length
              if (size > maxBytes || total > 50 * 1024 * 1024)
                invalid('ข้อมูล XLSX หลังคลายไฟล์เกินกำหนด')
              if (xml) xml.write(decoder.decode(chunk, { stream: true }))
            }
            if (xml) xml.write(decoder.decode()).close()
          } finally {
            stream.destroy()
          }
          zip.readEntry()
        })().catch(reject)
      })
      zip.readEntry()
    })
  } finally {
    zip.close()
  }
}

export async function parseStudentImport(
  buffer: Buffer,
  extension: string,
): Promise<Record<string, string>[]> {
  if (!buffer.length || buffer.length > maxBytes) invalid('ไฟล์ต้องไม่ว่างและไม่เกิน 20 MiB')
  let rows: string[][]
  try {
    if (extension === '.csv') {
      let count = 0
      rows = parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer), {
        bom: true,
        skip_empty_lines: true,
        max_record_size: 100_000,
        cast: (value, context) => {
          if (
            typeof context.index !== 'number' ||
            context.index >= importColumns.length ||
            value.length > 32767
          )
            invalid('มีคอลัมน์หรือข้อความเกินกำหนด')
          return value
        },
        on_record: (record: string[]) => {
          if (++count > importLimit + 1) invalid('เกิน 10,000 รายการ')
          return record
        },
      }) as string[][]
    } else if (extension === '.xlsx') {
      await checkWorkbook(buffer)
      const workbook = new ExcelJS.Workbook()
      await workbook.xlsx.load(buffer as unknown as Parameters<typeof workbook.xlsx.load>[0])
      if (workbook.worksheets.length !== 1 || workbook.worksheets[0]!.state !== 'visible')
        invalid('ใช้ XLSX ที่มีแผ่นงานเดียวและไม่ซ่อน')
      const sheet = workbook.worksheets[0]!
      rows = []
      sheet.eachRow((row) => {
        if (row.hidden) invalid('ไม่รองรับแถวที่ซ่อน')
        const cells: string[] = []
        row.eachCell({ includeEmpty: true }, (cell) => {
          if (cell.value !== null && typeof cell.value !== 'string')
            invalid('เซลล์ XLSX ต้องเป็นข้อความ ไม่ใช่ตัวเลข วันที่ สูตร หรือลิงก์')
          cells.push(cell.value ?? '')
        })
        rows.push(cells)
      })
      if (sheet.columns.some((column) => column.hidden)) invalid('ไม่รองรับคอลัมน์ที่ซ่อน')
    } else invalid('รองรับเฉพาะ CSV UTF-8 และ XLSX')
  } catch (error) {
    if (error instanceof AppError) throw error
    invalid('อ่านไฟล์ไม่ได้ กรุณาตรวจรูปแบบ CSV UTF-8 หรือ XLSX')
  }
  if (rows.length < 2 || rows.length > importLimit + 1) invalid('ไฟล์ต้องมีข้อมูล 1–10,000 รายการ')
  const columns = rows[0]!.map((s) => s.trim())
  if (
    new Set(columns).size !== columns.length ||
    columns.some((s) => !importColumns.includes(s)) ||
    !['studentCode', 'firstName', 'lastName'].every((s) => columns.includes(s))
  )
    invalid(
      'หัวคอลัมน์ไม่ถูกต้อง ต้องมี studentCode, firstName, lastName และห้ามมีคอลัมน์ซ้ำหรือไม่รู้จัก',
    )
  return rows.slice(1).map((row) => {
    if (row.length > columns.length) invalid('จำนวนคอลัมน์ไม่ตรงกับหัวตาราง')
    return Object.fromEntries(columns.map((column, i) => [column, row[i] ?? '']))
  })
}

export async function readStudentImport(path: string) {
  const extension = extname(path).toLowerCase()
  if (!['.csv', '.xlsx'].includes(extension)) invalid('รองรับเฉพาะ CSV UTF-8 และ XLSX')
  const file = await open(path, 'r')
  try {
    const stat = await file.stat()
    if (!stat.isFile() || stat.size > maxBytes) invalid('ต้องเป็นไฟล์ขนาดไม่เกิน 20 MiB')
    // A fixed buffer also bounds files that grow after stat().
    const buffer = Buffer.alloc(maxBytes + 1)
    let size = 0
    while (size < buffer.length) {
      const read = await file.read(buffer, size, buffer.length - size, null)
      if (!read.bytesRead) break
      size += read.bytesRead
    }
    return await parseStudentImport(buffer.subarray(0, size), extension)
  } finally {
    await file.close()
  }
}
