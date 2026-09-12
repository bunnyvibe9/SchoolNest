import { expect, it } from 'vitest'
import ExcelJS from 'exceljs'
import JSZip from 'jszip'
import { parseStudentImport, readStudentImport } from '../src/main/services/student-import-file'
import { encodeExport } from '../src/main/services/export-file'
const columns = ['studentCode', 'firstName', 'lastName']
const sample = { columns, rows: [['00123', 'สมชาย', 'ทดสอบ']] }
it('reads text CSV and XLSX without changing leading zeros, Unicode or quoted newlines', async () => {
  for (const format of ['csv', 'xlsx'] as const) {
    const file = await encodeExport(
      { columns, rows: [['00123', 'ชื่อ, "ไทย"', 'สอง\nบรรทัด']] },
      format,
    )
    expect(await parseStudentImport(file, `.${format}`)).toEqual([
      { studentCode: '00123', firstName: 'ชื่อ, "ไทย"', lastName: 'สอง\nบรรทัด' },
    ])
  }
})
it('rejects unknown/repeated/missing headers, malformed UTF-8, inconsistent fields and row/file bounds', async () => {
  for (const text of [
    'id,firstName,lastName\n1,a,b',
    'studentCode,studentCode,lastName\n1,a,b',
    'firstName,lastName\na,b',
    'studentCode,firstName,lastName\n1,a,b,c',
    'studentCode,firstName,lastName\n"unclosed,a,b',
    '',
  ])
    await expect(parseStudentImport(Buffer.from(text), '.csv')).rejects.toThrow()
  await expect(parseStudentImport(Buffer.from([0xff, 0xfe]), '.csv')).rejects.toThrow()
  await expect(parseStudentImport(Buffer.alloc(20 * 1024 * 1024 + 1), '.csv')).rejects.toThrow(
    '20 MiB',
  )
  const csv =
    columns.join(',') + '\n' + Array.from({ length: 10000 }, (_, n) => `${n},a,b`).join('\n')
  expect(await parseStudentImport(Buffer.from(csv), '.csv')).toHaveLength(10000)
  await expect(parseStudentImport(Buffer.from(csv + '\n10000,a,b'), '.csv')).rejects.toThrow(
    '10,000',
  )
  await expect(readStudentImport('/not/selected.exe')).rejects.toThrow('CSV')
})
it('rejects formulas, typed numbers/dates, rich text, hidden and multiple worksheets', async () => {
  for (const change of [
    (w: ExcelJS.Workbook) => {
      w.worksheets[0]!.getCell('A2').value = { formula: '1+1', result: 2 }
    },
    (w: ExcelJS.Workbook) => {
      w.worksheets[0]!.getCell('A2').value = 123
    },
    (w: ExcelJS.Workbook) => {
      w.worksheets[0]!.getCell('A2').value = new Date()
    },
    (w: ExcelJS.Workbook) => {
      w.worksheets[0]!.getCell('A2').value = { richText: [{ text: 'abc' }] }
    },
    (w: ExcelJS.Workbook) => {
      w.worksheets[0]!.getRow(2).hidden = true
    },
    (w: ExcelJS.Workbook) => {
      w.addWorksheet('Hidden', { state: 'hidden' })
    },
  ]) {
    const w = new ExcelJS.Workbook()
    w.addWorksheet('Data').addRows([columns, ...sample.rows])
    change(w)
    await expect(
      parseStudentImport(Buffer.from(await w.xlsx.writeBuffer()), '.xlsx'),
    ).rejects.toThrow()
  }
})
it('bounds actual decompressed bytes across archive entries', async () => {
  const expanded = await JSZip.loadAsync(await encodeExport(sample, 'xlsx'))
  for (let i = 0; i < 4; i++) expanded.file(`extra-${i}.dat`, Buffer.alloc(13 * 1024 * 1024))
  await expect(
    parseStudentImport(
      await expanded.generateAsync({
        type: 'nodebuffer',
        compression: 'DEFLATE',
        compressionOptions: { level: 1 },
      }),
      '.xlsx',
    ),
  ).rejects.toThrow('คลายไฟล์')
})
it('preflights XML coordinates, merges, DTD, overlapping column ranges and expanded ZIP size', async () => {
  const buffer = await encodeExport(sample, 'xlsx')
  const forged = Buffer.from(buffer)
  for (
    let offset = forged.indexOf(Buffer.from('504b0102', 'hex'));
    offset >= 0;
    offset = forged.indexOf(Buffer.from('504b0102', 'hex'), offset + 4)
  ) {
    const name = forged
      .subarray(offset + 46, offset + 46 + forged.readUInt16LE(offset + 28))
      .toString()
    if (name === 'xl/worksheets/sheet1.xml') forged.writeUInt32LE(1, offset + 24)
  }
  await expect(parseStudentImport(forged, '.xlsx')).rejects.toThrow()
  for (const replacement of [
    '<sheet sheetId="1000000000" name="Data"/>',
    '<sheet sheetId="1" name="__proto__"/>',
    '<definedName name="bad">Data!A1:XFD1048576</definedName>',
  ]) {
    const zip = await JSZip.loadAsync(buffer)
    zip.file('xl/workbook.xml', `<workbook><sheets>${replacement}</sheets></workbook>`)
    await expect(
      parseStudentImport(await zip.generateAsync({ type: 'nodebuffer' }), '.xlsx'),
    ).rejects.toThrow()
  }
  for (const xml of [
    '<worksheet><sheetData><row r="1000000000"/></sheetData></worksheet>',
    '<worksheet><sheetData><row r="2"><c r="XFD2"/></row></sheetData></worksheet>',
    '<worksheet><mergeCells><mergeCell ref="A1:XFD1048576"/></mergeCells></worksheet>',
    '<!DOCTYPE worksheet [<!ENTITY x "bad">]><worksheet/>',
    '<worksheet><cols><col min="1" max="16384"/><col min="1" max="16384"/></cols></worksheet>',
    '<worksheet><sheetData><row r="2"><c r="A2"/><c r="A2"/></row></sheetData></worksheet>',
    '<worksheet>' + ' '.repeat(20 * 1024 * 1024) + '</worksheet>',
    '<worksheet><sheetData><row r="2"><c r="A2"><is><t><![CDATA[' +
      'x'.repeat(32768) +
      ']]></t></is></c></row></sheetData></worksheet>',
  ]) {
    const zip = await JSZip.loadAsync(buffer)
    zip.file('xl/worksheets/sheet1.xml', xml)
    await expect(
      parseStudentImport(
        await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }),
        '.xlsx',
      ),
    ).rejects.toThrow()
  }
})
