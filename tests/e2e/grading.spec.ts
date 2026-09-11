import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setupInput } from '../fixtures'
test('copies, validates, archives and persists grading ranges through desktop forms', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'school-grading-ui-'))
  let app = await electron.launch({
    args: ['.'],
    env: { ...process.env, SCHOOL_TEST_USER_DATA: folder },
  })
  try {
    let page = await app.firstWindow()
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await expect(page.getByRole('heading', { name: 'ยินดีต้อนรับ' })).toBeVisible()
    expect(
      await page.evaluate((input) => window.school.setup.complete(input), setupInput),
    ).toMatchObject({ success: true })
    await page.reload()
    async function login() {
      await page.getByLabel('ชื่อผู้ใช้').fill(setupInput.admin.username)
      await page.getByLabel('รหัสผ่าน', { exact: false }).fill(setupInput.admin.password)
      await page.getByRole('button', { name: 'เข้าสู่ระบบ', exact: true }).click()
      await page.getByRole('link', { name: 'เกณฑ์การให้เกรด', exact: true }).click()
    }
    await login()
    await page.getByRole('button', { name: 'เพิ่มเกณฑ์', exact: true }).click()
    await page.getByLabel('ชื่อเกณฑ์', { exact: true }).fill('เกณฑ์เดียว')
    await page.getByLabel('เกรด 1', { exact: true }).fill('สำเร็จ')
    await page.getByRole('button', { name: 'เพิ่มช่วงคะแนน', exact: true }).click()
    await expect(page.getByLabel('ขอบล่าง 2', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'ลบช่วง 2', exact: true }).click()
    await page.getByRole('button', { name: 'บันทึกเกณฑ์', exact: true }).click()
    await expect(page.getByRole('cell', { name: 'เกณฑ์เดียว', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'สำเนา เกณฑ์มาตรฐาน 8 ระดับ', exact: true }).click()
    await page.getByLabel('ชื่อเกณฑ์', { exact: true }).fill('เกณฑ์ทดสอบ')
    await page.getByLabel('ขอบล่าง 2', { exact: true }).fill('51')
    await page.getByRole('button', { name: 'บันทึกเกณฑ์', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText('ไม่มีช่องว่าง')
    await page.getByLabel('ขอบล่าง 2', { exact: true }).fill('50')
    await page.getByLabel('เกรด 1', { exact: true }).fill('ไม่ผ่าน')
    await page.getByRole('button', { name: 'บันทึกเกณฑ์', exact: true }).click()
    await expect(page.getByRole('cell', { name: 'เกณฑ์ทดสอบ', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'แก้ไข เกณฑ์ทดสอบ', exact: true }).click()
    await expect(page.getByLabel('เกรด 1', { exact: true })).toHaveValue('ไม่ผ่าน')
    await page.getByRole('checkbox', { name: 'เปิดใช้งานเกณฑ์', exact: true }).uncheck()
    await page.getByRole('button', { name: 'บันทึกเกณฑ์', exact: true }).click()
    await expect(page.getByRole('cell', { name: 'ปิดใช้งาน', exact: true })).toBeVisible()
    await app.close()
    app = await electron.launch({
      args: ['.'],
      env: { ...process.env, SCHOOL_TEST_USER_DATA: folder },
    })
    page = await app.firstWindow()
    page.on('pageerror', (error) => errors.push(error.message))
    await login()
    await page.getByRole('combobox', { name: 'สถานะเกณฑ์', exact: true }).selectOption('inactive')
    await expect(page.getByRole('cell', { name: 'เกณฑ์ทดสอบ', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'แก้ไข เกณฑ์ทดสอบ', exact: true }).click()
    await expect(page.getByLabel('เกรด 1', { exact: true })).toHaveValue('ไม่ผ่าน')
    await expect(
      page.getByRole('checkbox', { name: 'เปิดใช้งานเกณฑ์', exact: true }),
    ).not.toBeChecked()
    await page
      .getByRole('heading', { name: 'เกณฑ์การให้เกรด', exact: true })
      .scrollIntoViewIfNeeded()
    await page.screenshot({ path: 'test-results/grading-ranges.png' })
    expect(errors).toEqual([])
  } finally {
    await app.close()
    rmSync(folder, { recursive: true, force: true })
  }
})
