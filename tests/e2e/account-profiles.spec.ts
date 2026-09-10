import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setupInput } from '../fixtures'
test('links student and guardian accounts through the UI without enabling a portal', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'school-account-ui-'))
  const app = await electron.launch({
    args: ['.'],
    env: { ...process.env, SCHOOL_TEST_USER_DATA: directory },
  })
  try {
    const page = await app.firstWindow()
    await expect(page.getByRole('heading', { name: 'ยินดีต้อนรับ' })).toBeVisible()
    expect(
      await page.evaluate((input) => window.school.setup.complete(input), setupInput),
    ).toMatchObject({ success: true })
    await page.reload()
    await page.getByLabel('ชื่อผู้ใช้').fill(setupInput.admin.username)
    await page.getByLabel('รหัสผ่าน', { exact: false }).fill(setupInput.admin.password)
    await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
    await expect(page.getByRole('button', { name: 'เมนูผู้ใช้' })).toBeVisible()
    const pupil = await page.evaluate(() =>
      window.school.students.save({
        data: {
          studentCode: 'STD-ACCOUNT',
          prefix: '',
          firstName: 'สมชาย',
          lastName: 'ใจดี',
          firstNameEn: '',
          lastNameEn: '',
          nickname: '',
          nationalId: '',
          birthDate: null,
          gender: 'unspecified',
          phone: '',
          email: '',
          address: '',
          admissionDate: null,
          status: 'studying',
          active: true,
        },
        guardians: [
          {
            data: {
              firstName: 'สมหญิง',
              lastName: 'ใจดี',
              phone: '',
              email: '',
              address: '',
              occupation: '',
            },
            relationship: 'มารดา',
            isPrimary: true,
          },
        ],
      }),
    )
    expect(pupil.success).toBe(true)
    await page.getByRole('link', { name: 'ผู้ใช้งาน', exact: true }).click()
    await page.getByRole('button', { name: 'เพิ่มผู้ใช้', exact: true }).click()
    let dialog = page.getByRole('dialog')
    await dialog.getByLabel('ชื่อผู้ใช้').fill('linked.account')
    await dialog.getByLabel('รหัสผ่านเริ่มต้น').fill('linked account password')
    await dialog.getByLabel('ประเภทประวัติ').selectOption('student')
    await dialog
      .getByRole('combobox', { name: 'ประวัตินักเรียน', exact: true })
      .selectOption({ label: 'STD-ACCOUNT · สมชาย ใจดี' })
    await dialog.getByRole('checkbox', { name: 'student student', exact: true }).check()
    await dialog.getByRole('button', { name: 'บันทึกผู้ใช้' }).click()
    await expect(page.getByRole('cell', { name: 'linked.account', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'การดำเนินการสำหรับ linked.account' }).click()
    await page.getByRole('menuitem', { name: 'แก้ไข', exact: true }).click()
    dialog = page.getByRole('dialog')
    await expect(dialog.getByLabel('ประเภทประวัติ')).toHaveValue('student')
    await dialog.getByLabel('ประเภทประวัติ').selectOption('guardian')
    await dialog
      .getByRole('combobox', { name: 'ประวัติผู้ปกครอง', exact: true })
      .selectOption({ label: 'สมหญิง ใจดี' })
    await dialog.getByRole('checkbox', { name: 'student student', exact: true }).uncheck()
    await dialog.getByRole('checkbox', { name: 'parent parent', exact: true }).check()
    await dialog.getByRole('button', { name: 'บันทึกผู้ใช้' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    const stored = await page.evaluate(() =>
      window.school.users.findAll({ page: 1, pageSize: 25, search: 'linked.account' }),
    )
    expect(stored).toMatchObject({
      success: true,
      data: {
        items: [
          {
            studentId: null,
            employeeId: null,
            guardianId: pupil.success ? pupil.data.guardians[0]!.id : '',
          },
        ],
      },
    })
    await page.reload()
    await page.getByRole('button', { name: 'การดำเนินการสำหรับ linked.account' }).click()
    await page.getByRole('menuitem', { name: 'แก้ไข', exact: true }).click()
    dialog = page.getByRole('dialog')
    await expect(dialog.getByLabel('ประเภทประวัติ')).toHaveValue('guardian')
    await expect(
      dialog.getByRole('combobox', { name: 'ประวัติผู้ปกครอง', exact: true }),
    ).toHaveValue(pupil.success ? pupil.data.guardians[0]!.id : '')
    await page.screenshot({ path: 'test-results/account-profile.png' })
    await dialog.getByRole('button', { name: 'ปิด', exact: true }).click()
    await page.getByRole('button', { name: 'เมนูผู้ใช้' }).click()
    await page.getByRole('menuitem', { name: 'ออกจากระบบ' }).click()
    await page.getByLabel('ชื่อผู้ใช้').fill('linked.account')
    await page.getByLabel('รหัสผ่าน', { exact: false }).fill('linked account password')
    await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
    await expect(page.getByText('ไม่มีสิทธิ์เข้าถึงหน้านี้', { exact: true })).toBeVisible()
    await expect(page.getByRole('link', { name: 'นักเรียน', exact: true })).toHaveCount(0)
  } finally {
    await app.close()
    rmSync(directory, { recursive: true, force: true })
  }
})
