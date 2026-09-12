import { expect, type ElectronApplication, type Page } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import ExcelJS from 'exceljs'
export async function studentImportFlow(app: ElectronApplication, page: Page, folder: string) {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.getByRole('link', { name: 'นำเข้านักเรียน', exact: true }).click()
  await app.evaluate(({ dialog }) => {
    dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] })
  })
  await page.getByRole('button', { name: 'เลือกไฟล์ CSV / XLSX', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('ไม่มีข้อมูลถูกบันทึก')
  const file = join(folder, 'students.csv'),
    template = join(folder, 'student-import.xlsx')
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath })
  }, template)
  await page.getByRole('button', { name: 'บันทึกแม่แบบ XLSX' }).click()
  await expect(page.getByRole('status')).toContainText('บันทึกแม่แบบแล้ว')
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.readFile(template)
  const sheet = workbook.worksheets[0]!
  expect(sheet.getCell('A1').value).toBe('studentCode')
  expect(sheet.getColumn(1).numFmt).toBe('@')
  expect(sheet.autoFilter).toBeUndefined()
  writeFileSync(
    file,
    'studentCode,firstName,lastName\nNEW-001,ใหม่,ทดสอบ\nNEW-001,ซ้ำ,ทดสอบ\nNEW-002,=1+1,ทดสอบ',
    'utf8',
  )
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] })
  }, file)
  await page.getByRole('button', { name: 'เลือกไฟล์ CSV / XLSX', exact: true }).click()
  await expect(page.getByRole('region', { name: 'ผลตรวจสอบไฟล์' })).toContainText('มีข้อผิดพลาด 3')
  await expect(page.getByRole('button', { name: 'ยืนยันนำเข้าทั้งชุด' })).toBeDisabled()
  await page.getByLabel('เฉพาะรายการที่มีข้อผิดพลาด').check()
  await expect(page.getByRole('table', { name: 'ตัวอย่างนำเข้านักเรียน' })).toContainText(
    'ห้ามใช้สูตร',
  )
  await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('light')
  await page.screenshot({ path: 'test-results/import-errors-light.png' })
  // Confirm discarding the invalid preview, then inspect a real XLSX produced from the template.
  sheet.addRow(['000045', '', 'นำเข้า XLSX', 'ทดสอบ'])
  await workbook.xlsx.writeFile(template)
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] })
  }, template)
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'เลือกไฟล์ CSV / XLSX', exact: true }).click()
  await expect(page.getByRole('region', { name: 'ผลตรวจสอบไฟล์' })).toContainText('มีข้อผิดพลาด 0')
  await page.getByRole('button', { name: '000045', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'ค่าที่จะนำเข้า' })).toContainText('unspecified')
  await page.keyboard.press('Escape')
  await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('dark')
  await page.screenshot({ path: 'test-results/import-preview-dark.png' })
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'ยืนยันนำเข้าทั้งชุด' }).click()
  await expect(page.getByRole('status')).toContainText('นำเข้าสำเร็จ 1 รายการ')
  writeFileSync(file, 'studentCode,firstName,lastName\n000046,นำเข้า CSV,ทดสอบ', 'utf8')
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] })
  }, file)
  await page.getByRole('button', { name: 'เลือกไฟล์ CSV / XLSX', exact: true }).click()
  await expect(page.getByRole('button', { name: 'ยืนยันนำเข้าทั้งชุด' })).toBeEnabled()
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'ยืนยันนำเข้าทั้งชุด' }).click()
  await expect(page.getByRole('status')).toContainText('นำเข้าสำเร็จ 1 รายการ')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect(errors).toEqual([])
}
