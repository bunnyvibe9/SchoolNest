import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setupInput, billingStudent } from '../fixtures'
test('finance staff issue immutable decimal invoices, change catalog prices and cancel across restart', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'school-billing-ui-'))
  let app = await electron.launch({
    args: ['.'],
    env: { ...process.env, SCHOOL_TEST_USER_DATA: folder },
  })
  try {
    let page = await app.firstWindow()
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await expect(page.getByRole('heading', { name: 'ยินดีต้อนรับ' })).toBeVisible()
    expect(
      await page.evaluate((input) => window.school.setup.complete(input), setupInput),
    ).toMatchObject({ success: true })
    await page.reload()
    await page.getByLabel('ชื่อผู้ใช้').fill(setupInput.admin.username)
    await page.getByLabel('รหัสผ่าน', { exact: false }).fill(setupInput.admin.password)
    await page.getByRole('button', { name: 'เข้าสู่ระบบ', exact: true }).click()
    await expect(page.getByRole('button', { name: 'เมนูผู้ใช้', exact: true })).toBeVisible()
    await page.evaluate(async (data) => {
      const student = await window.school.students.save({ data, guardians: [] })
      if (!student.success) throw Error(student.error.message)
      const roles = await window.school.roles.findAll()
      if (!roles.success) throw Error('roles fixture')
      const result = await window.school.users.create({
        username: 'finance.ui',
        password: 'finance UI test password',
        email: '',
        roleIds: [roles.data.find((row) => row.code === 'finance')!.id],
      })
      if (!result.success) throw Error('finance fixture')
    }, billingStudent)
    await page.getByRole('button', { name: 'เมนูผู้ใช้', exact: true }).click()
    await page.getByRole('menuitem', { name: 'ออกจากระบบ', exact: true }).click()
    async function login() {
      await page.getByLabel('ชื่อผู้ใช้').fill('finance.ui')
      await page.getByLabel('รหัสผ่าน', { exact: false }).fill('finance UI test password')
      await page.getByRole('button', { name: 'เข้าสู่ระบบ', exact: true }).click()
    }
    await login()
    await expect(page.getByRole('link', { name: 'เกณฑ์การให้เกรด', exact: true })).toHaveCount(0)
    await page.getByRole('link', { name: 'ประเภทค่าธรรมเนียม', exact: true }).click()
    await page.getByRole('button', { name: 'เพิ่มค่าธรรมเนียม', exact: true }).click()
    let dialog = page.getByRole('dialog')
    await dialog.getByLabel('รหัสค่าธรรมเนียม', { exact: true }).fill('TUITION')
    await dialog.getByLabel('ชื่อค่าธรรมเนียม', { exact: true }).fill('ค่าเล่าเรียน')
    await dialog.getByLabel('ราคาเริ่มต้น (บาท)', { exact: true }).fill('1.01')
    await dialog.getByRole('button', { name: 'บันทึกค่าธรรมเนียม', exact: true }).click()
    await expect(page.getByRole('cell', { name: 'TUITION', exact: true })).toBeVisible()
    await page.getByRole('link', { name: 'ใบแจ้งหนี้', exact: true }).click()
    await page.getByRole('button', { name: 'ออกใบแจ้งหนี้', exact: true }).click()
    await page
      .getByLabel('นักเรียน (รวมประวัติที่ปิดใช้งาน)', { exact: true })
      .selectOption({ label: 'BILL-001 นักเรียนทดสอบ การเงิน' })
    await page.getByLabel('วันที่ออกใบแจ้งหนี้', { exact: true }).fill('2026-06-01')
    await page.getByLabel('วันครบกำหนด', { exact: true }).fill('2026-06-30')
    await page.getByLabel('เพิ่มรายการค่าธรรมเนียม', { exact: true }).selectOption({ index: 1 })
    await page.getByRole('button', { name: 'เพิ่มรายการ', exact: true }).click()
    await page.getByLabel('จำนวน 1', { exact: true }).fill('2.5')
    await page.getByLabel('ส่วนลดรวม (บาท)', { exact: true }).fill('3')
    await page.getByRole('button', { name: 'ตรวจสอบยอด', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText('ส่วนลด')
    await page.getByLabel('ส่วนลดรวม (บาท)', { exact: true }).fill('0.53')
    await page.getByRole('button', { name: 'ตรวจสอบยอด', exact: true }).click()
    await expect(page.getByText('2.00', { exact: true })).toBeVisible()
    await expect(page.getByRole('cell', { name: '2.53', exact: true })).toBeVisible()
    page.once('dialog', (dialog) => void dialog.accept())
    await page.getByRole('button', { name: 'ยืนยันออกใบแจ้งหนี้', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'INV-2026-000001', exact: true })).toBeVisible()
    await expect(page.getByLabel('จำนวน 1', { exact: true })).toHaveCount(0)
    await page.screenshot({ path: 'test-results/invoice-issued.png' })
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('dark')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: 'test-results/invoice-dark-1280.png' })
    await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('light')
    await page.getByRole('link', { name: 'ประเภทค่าธรรมเนียม', exact: true }).click()
    await page.getByRole('button', { name: 'แก้ไข TUITION', exact: true }).click()
    dialog = page.getByRole('dialog')
    await dialog.getByLabel('ชื่อค่าธรรมเนียม', { exact: true }).fill('ค่าเล่าเรียนใหม่')
    await dialog.getByLabel('ราคาเริ่มต้น (บาท)', { exact: true }).fill('2.02')
    await dialog.getByRole('button', { name: 'บันทึกค่าธรรมเนียม', exact: true }).click()
    await expect(page.getByRole('cell', { name: '2.02', exact: true })).toBeVisible()
    await page.getByRole('link', { name: 'ใบแจ้งหนี้', exact: true }).click()
    await page.getByRole('button', { name: 'เปิด INV-2026-000001', exact: true }).click()
    await expect(
      page.getByRole('cell', { name: 'TUITION · ค่าเล่าเรียน', exact: true }),
    ).toBeVisible()
    await expect(page.getByRole('cell', { name: '1.01', exact: true })).toBeVisible()
    await page.getByLabel('เหตุผลยกเลิกใบแจ้งหนี้', { exact: true }).fill('ออกเอกสารทดสอบผิด')
    page.once('dialog', (dialog) => void dialog.accept())
    await page.getByRole('button', { name: 'ยกเลิกใบแจ้งหนี้', exact: true }).click()
    await expect(page.getByText('ยกเลิกแล้ว', { exact: true })).toBeVisible()
    await app.close()
    app = await electron.launch({
      args: ['.'],
      env: { ...process.env, SCHOOL_TEST_USER_DATA: folder },
    })
    page = await app.firstWindow()
    page.on('pageerror', (e) => errors.push(e.message))
    await login()
    await page.getByRole('link', { name: 'ใบแจ้งหนี้', exact: true }).click()
    await page.getByRole('button', { name: 'เปิด INV-2026-000001', exact: true }).click()
    await expect(page.getByText('ยกเลิกแล้ว', { exact: true })).toBeVisible()
    await expect(page.getByText('2.00', { exact: true })).toBeVisible()
    await expect(page.getByText('เหตุผลยกเลิก: ออกเอกสารทดสอบผิด', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'ยกเลิกใบแจ้งหนี้', exact: true })).toHaveCount(0)
    expect(errors).toEqual([])
  } finally {
    await app.evaluate(({ BrowserWindow }) => {
      for (const window of BrowserWindow.getAllWindows()) window.destroy()
    })
    await app.close()
    rmSync(folder, { recursive: true, force: true })
  }
})
