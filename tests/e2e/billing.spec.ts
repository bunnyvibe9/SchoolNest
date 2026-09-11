import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import ExcelJS from 'exceljs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setupInput, billingStudent } from '../fixtures'
test('finance staff issue invoices, allocate and reverse payments with persistent balances', async () => {
  test.setTimeout(60000)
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
    await page.getByRole('button', { name: 'บันทึกร่าง', exact: true }).click()
    await expect(page.getByRole('status')).toContainText('บันทึกร่างแล้ว')
    expect(
      await page.evaluate(async () => {
        const r = await window.school.billing.list({ page: 1, pageSize: 25, search: '' })
        return r.success ? r.data.total : -1
      }),
    ).toBe(0)
    await app.close()
    app = await electron.launch({
      args: ['.'],
      env: { ...process.env, SCHOOL_TEST_USER_DATA: folder },
    })
    page = await app.firstWindow()
    page.on('pageerror', (e) => errors.push(e.message))
    await login()
    await page.getByRole('link', { name: 'ร่างใบแจ้งหนี้', exact: true }).click()
    await page.getByRole('button', { name: 'เปิดร่าง BILL-001', exact: true }).click()
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('dark')
    await page.screenshot({ path: 'test-results/invoice-draft-dark-1280.png' })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('light')
    await page.getByRole('button', { name: 'แก้ไขร่าง', exact: true }).click()
    await expect(page.getByLabel('จำนวน 1', { exact: true })).toHaveValue('2.5')
    await expect(page.getByLabel('ส่วนลดรวม (บาท)', { exact: true })).toHaveValue('0.53')
    await page.getByLabel('หมายเหตุ', { exact: true }).fill('แก้ไขร่างหลังเปิดโปรแกรมใหม่')
    await page.screenshot({ path: 'test-results/invoice-draft.png' })
    await page.getByRole('button', { name: 'ตรวจสอบยอด', exact: true }).click()
    await expect(page.getByText('2.00', { exact: true })).toBeVisible()
    await expect(page.getByRole('cell', { name: '2.53', exact: true })).toBeVisible()
    page.once('dialog', (dialog) => void dialog.accept())
    await page.getByRole('button', { name: 'ยืนยันออกใบแจ้งหนี้', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'INV-2026-000001', exact: true })).toBeVisible()
    await page.getByRole('link', { name: 'ใบแจ้งหนี้', exact: true }).click()
    await page.getByRole('button', { name: 'เปิด INV-2026-000001', exact: true }).click()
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
    await page.evaluate(async () => {
      const students = await window.school.billing.students({
          page: 1,
          pageSize: 25,
          search: 'BILL-001',
        }),
        fees = await window.school.billing.fees({ page: 1, pageSize: 25, search: 'TUITION' })
      if (!students.success || !fees.success) throw Error('payment fixture')
      const input = {
          requestId: crypto.randomUUID(),
          studentId: students.data.items[0]!.id,
          issueDate: '2026-06-01',
          dueDate: '2026-06-30',
          note: 'companion invoice',
          discount: '0',
          items: [
            {
              feeTypeId: fees.data.items[0]!.id,
              description: '',
              quantity: '1',
              unitPrice: '2.02',
            },
          ],
        },
        preview = await window.school.billing.preview(input)
      if (!preview.success) throw Error(preview.error.message)
      const issued = await window.school.billing.issue({
        ...input,
        fingerprint: preview.data.fingerprint,
      })
      if (!issued.success) throw Error(issued.error.message)
    })
    await page.getByRole('button', { name: 'รับชำระใบแจ้งหนี้', exact: true }).click()
    await page.getByLabel('วันที่รับชำระ', { exact: true }).fill('2026-06-15')
    await page.getByRole('checkbox', { name: /INV-2026-000002/ }).check()
    await page.getByLabel('จัดสรร INV-2026-000001', { exact: true }).fill('0.75')
    await page.getByLabel('จัดสรร INV-2026-000002', { exact: true }).fill('1.01')
    await page.getByLabel('ยอดรับชำระ (บาท)', { exact: true }).fill('1.77')
    page.once('dialog', (dialog) => void dialog.accept())
    await page.getByRole('button', { name: 'บันทึกรับชำระ', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText('ยอดจัดสรร')
    await page.getByLabel('ยอดรับชำระ (บาท)', { exact: true }).fill('1.76')
    await page.screenshot({ path: 'test-results/payment-entry.png' })
    page.once('dialog', (dialog) => void dialog.accept())
    await page.getByRole('button', { name: 'บันทึกรับชำระ', exact: true }).click()
    await expect(
      page.getByText('รับชำระแล้ว 0.75 บาท · คงเหลือ 1.25 บาท', { exact: true }),
    ).toBeVisible()
    await expect(page.getByRole('button', { name: 'ยกเลิกใบแจ้งหนี้', exact: true })).toBeDisabled()
    await page.getByRole('button', { name: 'รับชำระใบแจ้งหนี้', exact: true }).click()
    await page.getByLabel('วันที่รับชำระ', { exact: true }).fill('2026-06-15')
    await page.getByLabel('ช่องทางชำระ', { exact: true }).selectOption('transfer')
    await page.getByLabel('เลขอ้างอิง', { exact: true }).fill('BANK-UI-002')
    page.once('dialog', (dialog) => void dialog.accept())
    await page.getByRole('button', { name: 'บันทึกรับชำระ', exact: true }).click()
    await expect(
      page.getByText('รับชำระแล้ว 2.00 บาท · คงเหลือ 0.00 บาท', { exact: true }),
    ).toBeVisible()
    await expect(page.getByRole('button', { name: 'รับชำระใบแจ้งหนี้', exact: true })).toHaveCount(
      0,
    )
    await page.getByRole('link', { name: 'รายงานการเงิน', exact: true }).click()
    await expect(page.getByRole('table', { name: 'ยอดการเงินสะสม' }).getByRole('cell')).toHaveText([
      '2',
      '4.02',
      '3.01',
      '1.01',
    ])
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.screenshot({ path: 'test-results/finance-report-light.png' })
    await app.close()
    app = await electron.launch({
      args: ['.'],
      env: { ...process.env, SCHOOL_TEST_USER_DATA: folder },
    })
    page = await app.firstWindow()
    page.on('pageerror', (e) => errors.push(e.message))
    await login()
    await page.getByRole('link', { name: 'ใบแจ้งหนี้', exact: true }).click()
    await page.getByRole('link', { name: 'รายงานการเงิน', exact: true }).click()
    await expect(page.getByRole('table', { name: 'ยอดการเงินสะสม' }).getByRole('cell')).toHaveText([
      '2',
      '4.02',
      '3.01',
      '1.01',
    ])
    await page.getByRole('link', { name: 'ตรวจใบแจ้งหนี้และยอดคงค้าง', exact: true }).click()
    await page.getByRole('checkbox', { name: 'เฉพาะคงค้าง', exact: true }).check()
    await expect(
      page.getByRole('button', { name: 'เปิด INV-2026-000001', exact: true }),
    ).toHaveCount(0)
    await expect(
      page.getByRole('button', { name: 'เปิด INV-2026-000002', exact: true }),
    ).toBeVisible()
    await page.getByRole('link', { name: 'การรับชำระ', exact: true }).click()
    for (const number of ['RCPT-2026-000001', 'RCPT-2026-000002']) {
      await page.getByRole('button', { name: `เปิด ${number}`, exact: true }).click()
      if (number.endsWith('1')) {
        await expect(page.getByRole('cell', { name: 'INV-2026-000002', exact: true })).toBeVisible()
        await page.setViewportSize({ width: 1280, height: 720 })
        await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('dark')
        await page.screenshot({ path: 'test-results/payment-dark-1280.png' })
        await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('light')
      }
      await page.getByLabel('เหตุผลยกเลิกการรับชำระ', { exact: true }).fill('ทดสอบกลับรายการ')
      page.once('dialog', (dialog) => void dialog.accept())
      await page.getByRole('button', { name: 'ยกเลิกการรับชำระ', exact: true }).click()
      await expect(page.getByText('เหตุผลยกเลิก: ทดสอบกลับรายการ', { exact: true })).toBeVisible()
      await page.getByRole('button', { name: 'กลับรายการรับชำระ', exact: true }).click()
    }
    await page.getByRole('link', { name: 'ใบแจ้งหนี้', exact: true }).click()
    await page.getByRole('button', { name: 'เปิด INV-2026-000001', exact: true }).click()
    await expect(
      page.getByText('รับชำระแล้ว 0.00 บาท · คงเหลือ 2.00 บาท', { exact: true }),
    ).toBeVisible()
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
    await page.getByRole('link', { name: 'ร่างใบแจ้งหนี้', exact: true }).click()
    await page.getByRole('combobox', { name: 'สถานะร่าง', exact: true }).selectOption('issued')
    await page.getByRole('button', { name: 'เปิดร่าง BILL-001', exact: true }).click()
    await expect(page.getByRole('button', { name: 'แก้ไขร่าง', exact: true })).toHaveCount(0)
    await page.getByRole('button', { name: 'เปิดเอกสารที่ออกจากร่าง', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'INV-2026-000001', exact: true })).toBeVisible()
    await expect(
      page.getByText('หมายเหตุ: แก้ไขร่างหลังเปิดโปรแกรมใหม่', { exact: true }),
    ).toBeVisible()
    await page.getByRole('button', { name: 'กลับรายการร่าง', exact: true }).click()
    await page.getByRole('button', { name: 'สร้างร่าง', exact: true }).click()
    await page
      .getByLabel('นักเรียน (รวมประวัติที่ปิดใช้งาน)', { exact: true })
      .selectOption({ label: 'BILL-001 นักเรียนทดสอบ การเงิน' })
    await page.getByLabel('วันที่ออกใบแจ้งหนี้', { exact: true }).fill('2030-01-01')
    await page.getByLabel('วันครบกำหนด', { exact: true }).fill('2030-01-31')
    await page.getByLabel('เพิ่มรายการค่าธรรมเนียม', { exact: true }).selectOption({ index: 1 })
    await page.getByRole('button', { name: 'เพิ่มรายการ', exact: true }).click()
    await page.getByRole('button', { name: 'บันทึกร่าง', exact: true }).click()
    await expect(page.getByRole('status')).toContainText('บันทึกร่างแล้ว')
    await page.getByRole('button', { name: 'กลับรายการร่าง', exact: true }).click()
    await page.getByRole('combobox', { name: 'สถานะร่าง', exact: true }).selectOption('draft')
    await page.getByRole('button', { name: 'เปิดร่าง BILL-001', exact: true }).click()
    await page.getByLabel('เหตุผลยกเลิกร่าง', { exact: true }).fill('เปลี่ยนแผนเรียกเก็บ')
    page.once('dialog', (dialog) => void dialog.accept())
    await page.getByRole('button', { name: 'ยกเลิกร่าง', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'ยกเลิกร่างแล้ว', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'แก้ไขร่าง', exact: true })).toHaveCount(0)
    expect(
      await page.evaluate(async () => {
        const r = await window.school.billing.list({ page: 1, pageSize: 25, search: '' })
        return r.success ? r.data.total : -1
      }),
    ).toBe(2)
    await page.getByRole('link', { name: 'นักเรียน', exact: true }).click()
    await page.getByRole('button', { name: 'ดูข้อมูล', exact: true }).click()
    await expect(page.getByRole('tab', { name: 'การเข้าเรียน', exact: true })).toHaveCount(0)
    await expect(page.getByRole('tab', { name: 'ผลการเรียน', exact: true })).toHaveCount(0)
    await page.getByRole('tab', { name: 'การเงิน', exact: true }).click()
    await expect(
      page.getByRole('button', { name: 'ดู INV-2026-000001', exact: true }),
    ).toBeVisible()
    await page.getByRole('button', { name: 'ดู INV-2026-000001', exact: true }).click()
    await expect(page.getByText('เหตุผลยกเลิก: ออกเอกสารทดสอบผิด', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'กลับประวัติการเงิน', exact: true }).click()
    await page
      .getByRole('combobox', { name: 'ประเภทประวัติการเงิน', exact: true })
      .selectOption('payments')
    await page.getByRole('button', { name: 'ดู RCPT-2026-000001', exact: true }).click()
    await expect(page.getByRole('cell', { name: 'INV-2026-000002', exact: true })).toBeVisible()
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.screenshot({ path: 'test-results/student-billing-history.png' })
    await page.getByRole('link', { name: 'รายงานการเงิน', exact: true }).click()
    await expect(page.getByRole('table', { name: 'ยอดการเงินสะสม' }).getByRole('cell')).toHaveText([
      '1',
      '2.02',
      '0.00',
      '2.02',
    ])
    await page.getByRole('button', { name: 'โหลดรายงานใหม่', exact: true }).click()
    await expect(page.getByRole('table', { name: 'ยอดการเงินสะสม' }).getByRole('cell')).toHaveText([
      '1',
      '2.02',
      '0.00',
      '2.02',
    ])
    await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('dark')
    await page.screenshot({ path: 'test-results/finance-report-dark.png' })
    await page.getByRole('link', { name: 'ภาพรวมโรงเรียน', exact: true }).click()
    await expect(page.getByRole('table', { name: 'ภาพรวมการเงิน' }).getByRole('cell')).toHaveText([
      '2.02',
      '0.00',
      '2.02',
    ])
    await expect(page.getByRole('table', { name: 'ภาพรวมการเข้าเรียนวันนี้' })).toHaveCount(0)
    await expect(page.getByRole('table', { name: 'ภาพรวมผลการเรียน' })).toHaveCount(0)
    const dashboard = await page.evaluate(() => window.school.dashboard.summary())
    expect(dashboard.success).toBe(true)
    if (dashboard.success) {
      expect(dashboard.data).not.toHaveProperty('attendance')
      expect(dashboard.data).not.toHaveProperty('grades')
    }
    await page.reload()
    await expect(page.getByRole('table', { name: 'ภาพรวมการเงิน' }).getByRole('cell')).toHaveText([
      '2.02',
      '0.00',
      '2.02',
    ])
    await page.getByRole('link', { name: 'ส่งออกข้อมูล', exact: true }).click()
    await expect(page.getByLabel('ชุดข้อมูล').locator('option')).toHaveCount(2)
    await page.getByLabel('ชุดข้อมูล').selectOption('invoices')
    await page.getByLabel('รูปแบบไฟล์').selectOption('csv')
    const csvPath = join(folder, 'invoices.csv'),
      xlsxPath = join(folder, 'payments.xlsx')
    // Automate the OS dialog response only; Main still validates and writes real files.
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath })
    }, csvPath)
    await page.getByRole('button', { name: 'เลือกที่บันทึกและส่งออก', exact: true }).click()
    await expect(page.getByRole('status')).toContainText('ส่งออก 1 แถวแล้ว: invoices.csv')
    const csv = readFileSync(csvPath, 'utf8')
    expect(csv).toContain('INV-2026-000002')
    expect(csv).not.toContain('INV-2026-000001')
    await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('light')
    await page.screenshot({ path: 'test-results/export-light.png' })
    await page.getByLabel('ชุดข้อมูล').selectOption('payments')
    await page.getByLabel('รูปแบบไฟล์').selectOption('xlsx')
    await page
      .getByRole('checkbox', { name: 'รวมรายการยกเลิก / ฉบับที่เปิดแก้ไข', exact: true })
      .check()
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath })
    }, xlsxPath)
    await page.getByRole('button', { name: 'เลือกที่บันทึกและส่งออก', exact: true }).click()
    await expect(page.getByRole('status')).toContainText('ส่งออก 3 แถวแล้ว: payments.xlsx')
    const workbook = new ExcelJS.Workbook()
    await workbook.xlsx.readFile(xlsxPath)
    const sheet = workbook.worksheets[0]!
    expect(sheet.rowCount).toBe(4)
    expect(sheet.getCell('D2').value).toBe('BILL-001')
    expect(sheet.getCell('J2').type).toBe(ExcelJS.ValueType.String)
    await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('dark')
    await page.screenshot({ path: 'test-results/export-dark.png' })
    await app.evaluate(({ dialog }) => {
      dialog.showSaveDialog = async () => ({ canceled: true, filePath: '' })
    })
    await page.getByRole('button', { name: 'เลือกที่บันทึกและส่งออก', exact: true }).click()
    await expect(page.getByRole('status')).toHaveText('ยกเลิกการเลือกไฟล์แล้ว')
    expect(readFileSync(csvPath, 'utf8')).toBe(csv)
    expect(errors).toEqual([])
  } finally {
    await app.evaluate(({ BrowserWindow }) => {
      for (const window of BrowserWindow.getAllWindows()) window.destroy()
    })
    await app.close()
    rmSync(folder, { recursive: true, force: true })
  }
})
