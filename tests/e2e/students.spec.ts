import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setupInput } from '../fixtures'
import { studentImportFlow } from './student-import-flow'
import { backupFlow } from './backup-flow'
import { auditFlow } from './audit-flow'
import { restoreFlow, restoreFailureFlow } from './restore-flow'
import { interruptedRestoreFixture } from './restore-recovery-fixture'
test('persists student, shared guardian edits, enrollment, transfer, closure and archival through desktop UI', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'school-student-ui-'))
  const launch = () =>
    electron.launch({ args: ['.'], env: { ...process.env, SCHOOL_TEST_USER_DATA: folder } })
  let app = await launch()
  try {
    let page = await app.firstWindow()
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await expect(page.getByRole('heading', { name: 'ยินดีต้อนรับ' })).toBeVisible()
    expect(
      await page.evaluate((input) => window.school.setup.complete(input), setupInput),
    ).toMatchObject({ success: true })
    await page.reload()
    await page.getByLabel('ชื่อผู้ใช้').fill(setupInput.admin.username)
    await page.getByLabel('รหัสผ่าน', { exact: false }).fill(setupInput.admin.password)
    await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
    await expect(page.getByRole('button', { name: 'เมนูผู้ใช้' })).toBeVisible()
    await page.evaluate(async () => {
      const years = await window.school.academics.year.findAll({
        page: 1,
        pageSize: 25,
        search: '',
      })
      if (!years.success) throw Error('Missing year')
      const level = await window.school.academics.level.save({
        kind: 'level',
        data: { code: 'P1', nameTh: 'ป.1', nameEn: '', levelNo: 1, sortOrder: 1, active: true },
      })
      if (!level.success) throw Error('Missing level')
      for (const n of [1, 2]) {
        const room = await window.school.academics.classroom.save({
          kind: 'classroom',
          data: {
            code: `P1-${n}`,
            name: `ป.1/${n}`,
            academicYearId: years.data.items[0]!.id,
            gradeLevelId: level.data.id,
            homeroomTeacherId: null,
            capacity: 30,
            active: true,
          },
        })
        if (!room.success) throw Error('Room save failed')
      }
    })
    await page.getByRole('link', { name: 'นักเรียน', exact: true }).click()
    await page.getByRole('button', { name: 'เพิ่มนักเรียน', exact: true }).click()
    let dialog = page.getByRole('dialog')
    await dialog.getByLabel('รหัสนักเรียน').fill('STD-UI-001')
    await dialog.locator('#student-firstName').fill('สมชาย')
    await dialog.locator('#student-lastName').fill('ใจดี')
    await dialog.getByLabel('วันรับเข้า').fill('2026-05-01')
    await dialog.getByRole('button', { name: 'เพิ่มผู้ปกครองใหม่' }).click()
    await dialog.getByLabel('ชื่อผู้ปกครอง', { exact: true }).fill('สมหญิง')
    await dialog.getByLabel('นามสกุลผู้ปกครอง', { exact: true }).fill('ใจดี')
    await dialog.getByLabel('โทรศัพท์ผู้ปกครอง').fill('0811111111')
    await dialog.getByRole('button', { name: 'บันทึกนักเรียน', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'สมชาย ใจดี', exact: true })).toBeVisible()
    await page.getByRole('tab', { name: 'ผู้ปกครอง', exact: true }).click()
    await expect(page.getByRole('cell', { name: 'สมหญิง ใจดี', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'แก้ไขผู้ปกครอง', exact: true }).click()
    dialog = page.getByRole('dialog')
    await dialog.getByLabel('โทรศัพท์ผู้ปกครอง').fill('0822222222')
    await dialog.getByRole('button', { name: 'บันทึกผู้ปกครอง', exact: true }).click()
    await expect(page.getByRole('cell', { name: '0822222222', exact: true })).toBeVisible()
    await page.getByRole('tab', { name: 'การลงทะเบียน', exact: true }).click()
    await page.getByRole('button', { name: 'ลงทะเบียนเรียน', exact: true }).click()
    dialog = page.getByRole('dialog')
    await dialog
      .getByRole('combobox', { name: 'ปีการศึกษา', exact: true })
      .selectOption({ label: '2569' })
    await dialog
      .getByRole('combobox', { name: 'ห้องเรียน', exact: true })
      .selectOption({ label: 'P1-1 ป.1/1 2569' })
    await dialog.getByLabel('มีผลตั้งแต่วันที่').fill('2026-05-01')
    await dialog.getByRole('button', { name: 'บันทึกการลงทะเบียน', exact: true }).click()
    await expect(page.getByRole('cell', { name: 'ป.1/1', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'ย้ายห้องเรียน', exact: true }).click()
    dialog = page.getByRole('dialog')
    await dialog
      .getByRole('combobox', { name: 'ห้องเรียน', exact: true })
      .selectOption({ label: 'P1-2 ป.1/2 2569' })
    await dialog.getByLabel('มีผลตั้งแต่วันที่').fill('2026-06-01')
    await dialog.getByLabel('เหตุผล').fill('ปรับห้องเรียน')
    await dialog.getByRole('button', { name: 'บันทึกการลงทะเบียน', exact: true }).click()
    await expect(page.getByRole('cell', { name: 'ป.1/2', exact: true })).toBeVisible()
    await page.screenshot({ path: 'test-results/student-enrollment.png' })
    await page.getByRole('button', { name: 'แก้ไขประวัติการย้าย', exact: true }).click()
    dialog = page.getByRole('dialog')
    await expect(dialog.getByLabel('มีผลตั้งแต่วันที่')).toHaveValue('2026-06-01')
    await dialog.getByLabel('มีผลตั้งแต่วันที่').fill('2026-06-03')
    await dialog.getByLabel('เหตุผล').fill('แก้วันย้ายตามเอกสาร')
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.screenshot({ path: 'test-results/transfer-correction.png' })
    await dialog.getByRole('button', { name: 'ยืนยันแก้ไขการย้ายห้อง', exact: true }).click()
    await expect(page.getByRole('cell', { name: '2026-06-03', exact: true })).toHaveCount(2)
    await expect(page.getByRole('cell', { name: 'แก้วันย้ายตามเอกสาร', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'ย้ายห้องเรียน', exact: true }).click()
    dialog = page.getByRole('dialog')
    await dialog
      .getByRole('combobox', { name: 'ห้องเรียน', exact: true })
      .selectOption({ label: 'P1-1 ป.1/1 2569' })
    await dialog.getByLabel('มีผลตั้งแต่วันที่').fill('2026-06-15')
    await dialog.getByLabel('เหตุผล').fill('ย้ายกลับห้องเดิม')
    await dialog.getByRole('button', { name: 'บันทึกการลงทะเบียน', exact: true }).click()
    await page.getByRole('button', { name: 'สิ้นสุดการลงทะเบียน', exact: true }).click()
    dialog = page.getByRole('dialog')
    await dialog.getByLabel('สิ้นสุดตั้งแต่วันที่').fill('2026-07-01')
    await dialog.getByLabel('ผลการลงทะเบียน').selectOption('withdrawn')
    await dialog.getByLabel('เหตุผล').fill('ย้ายโรงเรียน')
    await dialog.getByRole('button', { name: 'ยืนยันสิ้นสุดการลงทะเบียน', exact: true }).click()
    await expect(page.getByText('ถอนการลงทะเบียน', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'แก้ไขประวัติการย้าย', exact: true }).click()
    dialog = page.getByRole('dialog')
    await dialog
      .getByLabel('รายการย้ายที่ต้องการแก้ไข')
      .selectOption({ label: '2026-06-03 · ป.1/2' })
    await expect(dialog.getByLabel('มีผลตั้งแต่วันที่')).toHaveValue('2026-06-03')
    await dialog.getByLabel('มีผลตั้งแต่วันที่').fill('2026-06-05')
    await dialog.getByLabel('เหตุผล').fill('แก้รายการก่อนหน้าโดยไม่เปิดการลงทะเบียน')
    page.once('dialog', (confirmation) => void confirmation.dismiss())
    await dialog
      .getByLabel('รายการย้ายที่ต้องการแก้ไข')
      .selectOption({ label: '2026-06-15 · ป.1/1' })
    await expect(
      dialog.getByLabel('รายการย้ายที่ต้องการแก้ไข').locator('option:checked'),
    ).toContainText('2026-06-03')
    await expect(dialog.getByLabel('มีผลตั้งแต่วันที่')).toHaveValue('2026-06-05')
    await page.screenshot({ path: 'test-results/historical-transfer-correction.png' })
    await dialog.getByRole('button', { name: 'ยืนยันแก้ไขการย้ายห้อง', exact: true }).click()
    await expect(page.getByText('ถอนการลงทะเบียน', { exact: true })).toBeVisible()
    await expect(page.getByRole('cell', { name: '2026-06-05', exact: true })).toHaveCount(2)
    await page.getByRole('button', { name: 'เปิดการลงทะเบียนอีกครั้ง', exact: true }).click()
    dialog = page.getByRole('dialog')
    await expect(dialog.getByText(/2026-07-01/)).toBeVisible()
    await dialog.getByLabel('เหตุผล').fill('ตรวจสอบแล้ว ยังศึกษาอยู่')
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.screenshot({ path: 'test-results/enrollment-reopen.png' })
    await dialog
      .getByRole('button', { name: 'ยืนยันเปิดการลงทะเบียนอีกครั้ง', exact: true })
      .click()
    await expect(page.getByText('ลงทะเบียนอยู่', { exact: true })).toBeVisible()
    await app.close()
    app = await launch()
    page = await app.firstWindow()
    page.on('pageerror', (error) => errors.push(error.message))
    await page.getByLabel('ชื่อผู้ใช้').fill(setupInput.admin.username)
    await page.getByLabel('รหัสผ่าน', { exact: false }).fill(setupInput.admin.password)
    await page.getByRole('button', { name: 'เข้าสู่ระบบ', exact: true }).click()
    await page.getByRole('link', { name: 'นักเรียน', exact: true }).click()
    await page.getByRole('button', { name: 'ดูข้อมูล', exact: true }).click()
    await page.getByRole('tab', { name: 'การลงทะเบียน', exact: true }).click()
    await expect(page.getByText('ลงทะเบียนอยู่', { exact: true })).toBeVisible()
    await expect(
      page.getByText('เหตุผลเปิดอีกครั้ง: ตรวจสอบแล้ว ยังศึกษาอยู่', { exact: true }),
    ).toBeVisible()
    await expect(page.getByRole('cell', { name: 'สิ้นปีการศึกษา', exact: true })).toBeVisible()
    await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('dark')
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.screenshot({ path: 'test-results/enrollment-reopened-dark.png' })
    await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('light')
    await page.getByRole('button', { name: 'สิ้นสุดการลงทะเบียน', exact: true }).click()
    dialog = page.getByRole('dialog')
    await dialog.getByLabel('สิ้นสุดตั้งแต่วันที่').fill('2026-07-01')
    await dialog.getByLabel('ผลการลงทะเบียน').selectOption('withdrawn')
    await dialog.getByLabel('เหตุผล').fill('ตรวจสอบการย้ายโรงเรียนแล้ว')
    await dialog.getByRole('button', { name: 'ยืนยันสิ้นสุดการลงทะเบียน', exact: true }).click()
    await expect(page.getByText('ถอนการลงทะเบียน', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'แก้ไขนักเรียน', exact: true }).click()
    dialog = page.getByRole('dialog')
    await dialog.getByLabel('แสดงในรายการที่เปิดใช้งาน').uncheck()
    await dialog.getByRole('button', { name: 'บันทึกนักเรียน', exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.getByRole('button', { name: 'ยกเลิกการย้าย', exact: true }).click()
    dialog = page.getByRole('dialog')
    await dialog
      .getByLabel('รายการย้ายที่ต้องการยกเลิก')
      .selectOption({ label: '2026-06-05 · ป.1/2' })
    await dialog.getByLabel('เหตุผล').fill('ยกเลิกรายการย้ายที่บันทึกผิด')
    await page.screenshot({ path: 'test-results/transfer-cancel.png' })
    await dialog.getByRole('button', { name: 'ยืนยันยกเลิกการย้าย', exact: true }).click()
    await expect(
      page.getByRole('table', { name: 'รายการย้ายที่ยกเลิกปี 2569', exact: true }),
    ).toContainText('ยกเลิกรายการย้ายที่บันทึกผิด')
    await expect(page.getByText('ถอนการลงทะเบียน', { exact: true })).toBeVisible()
    await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('dark')
    await page.screenshot({ path: 'test-results/transfer-cancelled-dark.png' })
    expect(errors).toEqual([])
    await app.close()
    app = await launch()
    page = await app.firstWindow()
    await page.getByLabel('ชื่อผู้ใช้').fill(setupInput.admin.username)
    await page.getByLabel('รหัสผ่าน', { exact: false }).fill(setupInput.admin.password)
    await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
    await page.getByRole('link', { name: 'นักเรียน', exact: true }).click()
    await expect(page.getByRole('cell', { name: 'STD-UI-001', exact: true })).toBeVisible()
    const stored = await page.evaluate(async () => {
      const rows = await window.school.students.findAll({
        page: 1,
        pageSize: 25,
        search: 'STD-UI-001',
      })
      if (!rows.success) throw Error('List failed')
      return window.school.students.findById(rows.data.items[0]!.id)
    })
    expect(stored).toMatchObject({
      success: true,
      data: {
        data: { active: false },
        guardians: [{ phone: '0822222222' }],
        enrollments: [
          {
            status: 'withdrawn',
            history: [
              { endDate: '2026-06-15' },
              { startDate: '2026-06-15', endDate: '2026-07-01' },
            ],
            cancelledHistory: [
              {
                startDate: '2026-06-05',
                endDate: '2026-06-15',
                classroomName: 'ป.1/2',
                cancellationReason: 'ยกเลิกรายการย้ายที่บันทึกผิด',
              },
            ],
          },
        ],
      },
    })
    await studentImportFlow(app, page, folder)
    await app.close()
    app = await launch()
    page = await app.firstWindow()
    await page.getByLabel('ชื่อผู้ใช้').fill(setupInput.admin.username)
    await page.getByLabel('รหัสผ่าน', { exact: false }).fill(setupInput.admin.password)
    await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
    await expect(page.getByRole('button', { name: 'เมนูผู้ใช้' })).toBeVisible()
    const imported = await page.evaluate(async () => {
      const result = await window.school.students.findAll({
        page: 1,
        pageSize: 25,
        search: '00004',
      })
      if (!result.success) throw Error('Missing imported students')
      return Promise.all(result.data.items.map((item) => window.school.students.findById(item.id)))
    })
    expect(imported).toHaveLength(2)
    for (const result of imported)
      expect(result).toMatchObject({
        success: true,
        data: { guardians: [], enrollments: [], data: { active: true, gender: 'unspecified' } },
      })
    await backupFlow(page, folder)
    await app.close()
    interruptedRestoreFixture(folder)
    app = await launch()
    page = await app.firstWindow()
    await page.getByLabel('ชื่อผู้ใช้').fill(setupInput.admin.username)
    await page.getByLabel('รหัสผ่าน', { exact: false }).fill(setupInput.admin.password)
    await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
    await expect(page.getByRole('button', { name: 'เมนูผู้ใช้' })).toBeVisible()
    expect(await page.evaluate(() => window.school.system.status())).toMatchObject({
      success: true,
      data: { initialized: true, schoolName: setupInput.school.nameTh },
    })
    expect(
      await page.evaluate(() =>
        window.school.students.findAll({ page: 1, pageSize: 25, search: '00004' }),
      ),
    ).toMatchObject({ success: true, data: { total: 2 } })
    await restoreFlow(app, page, folder)
    app = await launch()
    page = await app.firstWindow()
    await page.getByLabel('ชื่อผู้ใช้').fill(setupInput.admin.username)
    await page.getByLabel('รหัสผ่าน', { exact: false }).fill(setupInput.admin.password)
    await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
    await expect(page.getByRole('button', { name: 'เมนูผู้ใช้' })).toBeVisible()
    expect(await page.evaluate(() => window.school.system.status())).toMatchObject({
      success: true,
      data: { schoolName: setupInput.school.nameTh },
    })
    await page.getByRole('link', { name: 'กู้คืนข้อมูล', exact: true }).click()
    await expect(page.getByLabel('ผลกู้คืนครั้งล่าสุด')).toContainText('กู้คืนสำเร็จ')
    expect(await page.evaluate(() => window.school.restores.latest())).toMatchObject({
      success: true,
      data: { phase: 'complete' },
    })
    await app.evaluate(({ shell }) => {
      shell.showItemInFolder = (path) => {
        ;(globalThis as unknown as { revealed: string }).revealed = path
      }
    })
    await page.getByRole('button', { name: 'แสดงสำเนาก่อนกู้คืน' }).click()
    await expect
      .poll(() => app.evaluate(() => (globalThis as unknown as { revealed: string }).revealed))
      .toContain('safety.db')
    await page.screenshot({ path: 'test-results/restore-complete.png' })
    const fault = await restoreFailureFlow(app, page, folder)
    writeFileSync(fault.journal, fault.saved)
    app = await launch()
    page = await app.firstWindow()
    await page.getByLabel('ชื่อผู้ใช้').fill(setupInput.admin.username)
    await page.getByLabel('รหัสผ่าน', { exact: false }).fill(setupInput.admin.password)
    await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
    await expect(page.getByRole('button', { name: 'เมนูผู้ใช้' })).toBeVisible()
    expect(await page.evaluate(() => window.school.system.status())).toMatchObject({
      success: true,
      data: { schoolName: 'ข้อมูลเดิมหลังข้อผิดพลาด' },
    })
    const auditErrors: string[] = []
    page.on('pageerror', (error) => auditErrors.push(error.message))
    await auditFlow(page)
    expect(auditErrors).toEqual([])
  } finally {
    await app
      .evaluate(({ dialog }) => {
        dialog.showMessageBoxSync = () => 1
      })
      .catch(() => {})
    await app.close()
    rmSync(folder, { recursive: true, force: true })
  }
})
