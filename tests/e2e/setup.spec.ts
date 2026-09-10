import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('sandboxed desktop setup, login and persistent school', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'school-e2e-'))
  const launch = () =>
    electron.launch({ args: ['.'], env: { ...process.env, SCHOOL_TEST_USER_DATA: folder } })
  const app = await launch()
  try {
    const page = await app.firstWindow()
    await expect(page.getByRole('heading', { name: 'ยินดีต้อนรับ' })).toBeVisible()
    const isolated = await page.evaluate(() => ({
      require: typeof Reflect.get(window, 'require'),
      process: typeof Reflect.get(window, 'process'),
      api: typeof window.school,
      ipc: typeof Reflect.get(window.school, 'ipcRenderer'),
    }))
    expect(isolated).toEqual({
      require: 'undefined',
      process: 'undefined',
      api: 'object',
      ipc: 'undefined',
    })
    await page.getByRole('button', { name: 'เริ่มตั้งค่า' }).click()
    await page.getByLabel('รหัสโรงเรียน').fill('E2E')
    await page.getByLabel('ชื่อโรงเรียน (ไทย)').fill('โรงเรียนทดสอบเดสก์ท็อป')
    await page.getByRole('button', { name: 'ถัดไป' }).click()
    await page.getByLabel('ปีการศึกษา', { exact: false }).fill('2569')
    await page.getByLabel('วันเริ่มต้น').fill('2026-05-01')
    await page.getByLabel('วันสิ้นสุด').fill('2027-04-30')
    await page.getByRole('button', { name: 'ถัดไป' }).click()
    await page.getByLabel('วันเริ่มต้น').fill('2026-05-01')
    await page.getByLabel('วันสิ้นสุด').fill('2026-10-31')
    await page.getByRole('button', { name: 'ถัดไป' }).click()
    await page.getByLabel('ชื่อผู้ใช้').fill('admin')
    await page.locator('#admin-password').fill('desktop secure password')
    await page.getByLabel('ยืนยันรหัสผ่าน').fill('desktop secure password')
    await page.getByRole('button', { name: 'ถัดไป' }).click()
    await page.getByRole('button', { name: 'สร้างโรงเรียน' }).click()
    await expect(page.getByRole('heading', { name: 'เข้าสู่ระบบ' })).toBeVisible()
    await page.getByLabel('ชื่อผู้ใช้').fill('admin')
    await page.getByLabel('รหัสผ่าน', { exact: false }).fill('desktop secure password')
    await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
    await expect(page.getByRole('button', { name: 'ออกจากระบบ' })).toBeVisible()
    await page.screenshot({ path: 'test-results/workspace.png' })
    await page.getByRole('button', { name: 'ออกจากระบบ' }).click()
    await expect(page.getByRole('heading', { name: 'เข้าสู่ระบบ' })).toBeVisible()
  } finally {
    await app.close()
  }
  const restarted = await launch()
  try {
    await expect(
      (await restarted.firstWindow()).getByRole('heading', { name: 'เข้าสู่ระบบ' }),
    ).toBeVisible()
  } finally {
    await restarted.close()
    rmSync(folder, { recursive: true, force: true })
  }
})
