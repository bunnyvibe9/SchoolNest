import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('sandboxed desktop setup, login and persistent school', async () => {
  const root = mkdtempSync(join(tmpdir(), 'school-e2e-'))
  const folder = join(root, 'new-profile')
  const launch = () =>
    electron.launch({ args: ['.'], env: { ...process.env, SCHOOL_TEST_USER_DATA: folder } })
  const app = await launch()
  try {
    const page = await app.firstWindow()
    const rendererErrors: string[] = []
    page.on('pageerror', (error) => rendererErrors.push(error.message))
    await expect(page.getByRole('heading', { name: 'ยินดีต้อนรับ' })).toBeVisible()
    await expect(page).toHaveTitle('SchoolNest')
    await expect(page.locator('.brand')).toHaveText('SchoolNest')
    expect(
      await page
        .locator('.brand img')
        .evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0),
    ).toBe(true)
    expect(
      await app.evaluate(({ app }) => ({ name: app.getName(), profile: app.getPath('userData') })),
    ).toEqual({ name: 'SchoolNest', profile: folder })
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
    expect(
      await page.evaluate(() => window.school.users.findAll({ page: 1, pageSize: 25, search: '' })),
    ).toMatchObject({ success: false, error: { code: 'UNAUTHENTICATED' } })
    expect(
      await page.evaluate(() =>
        window.school.users.findAll({ page: -1, pageSize: 10000, search: '' }),
      ),
    ).toMatchObject({ success: false, error: { code: 'VALIDATION_ERROR' } })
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
    await expect(page.getByRole('button', { name: 'เมนูผู้ใช้' })).toBeVisible()
    await page.getByLabel('ชื่อโรงเรียน (ไทย)').fill('โรงเรียนทดสอบที่แก้ไขแล้ว')
    await page.getByRole('button', { name: 'บันทึกข้อมูลโรงเรียน' }).click()
    await expect(page.getByText('บันทึกข้อมูลโรงเรียนแล้ว', { exact: true })).toBeVisible()
    await page.getByLabel('โทรศัพท์', { exact: true }).fill('020111111')
    expect(
      await page.evaluate(async () => {
        const result = await window.school.school.get()
        if (!result.success) throw Error('school unavailable')
        const school = result.data
        return window.school.school.update({
          code: school.code,
          nameTh: school.nameTh,
          nameEn: school.nameEn ?? '',
          address: school.address ?? '',
          email: school.email ?? '',
          phone: '020222222',
          expectedUpdatedAt: school.updatedAt,
        })
      }),
    ).toMatchObject({ success: true })
    await page.getByRole('button', { name: 'บันทึกข้อมูลโรงเรียน', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText('ข้อมูลถูกแก้ไขแล้ว')
    page.once('dialog', (dialog) => void dialog.dismiss())
    await page.getByRole('button', { name: 'โหลดข้อมูลใหม่', exact: true }).click()
    await expect(page.getByLabel('โทรศัพท์', { exact: true })).toHaveValue('020111111')
    page.once('dialog', (dialog) => void dialog.accept())
    await page.getByRole('button', { name: 'โหลดข้อมูลใหม่', exact: true }).click()
    await expect(page.getByLabel('โทรศัพท์', { exact: true })).toHaveValue('020222222')
    await expect(
      page.getByRole('button', { name: 'บันทึกข้อมูลโรงเรียน', exact: true }),
    ).toBeDisabled()
    await page.getByLabel('โทรศัพท์', { exact: true }).fill(' 020333333 ')
    await page.getByRole('button', { name: 'บันทึกข้อมูลโรงเรียน', exact: true }).click()
    await expect(page.getByLabel('โทรศัพท์', { exact: true })).toHaveValue('020333333')
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('light')
    await page.screenshot({ path: 'test-results/school-settings-light.png' })
    await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('dark')
    await page.screenshot({ path: 'test-results/school-settings-dark.png' })
    await expect(page.getByRole('combobox', { name: 'รูปแบบสี' })).toBeEnabled()
    expect(
      await page.evaluate(async () => {
        const session = await window.school.auth.current()
        if (!session.success || !session.data) throw Error('missing session')
        const userId = session.data.id,
          result = await window.school.appearance.get({ userId })
        if (!result.success) throw Error('missing preference')
        return window.school.appearance.save({
          userId,
          theme: 'system',
          expectedUpdatedAt: result.data.updatedAt,
        })
      }),
    ).toMatchObject({ success: true })
    await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('light')
    await expect(page.getByRole('alert')).toContainText('จำรูปแบบสีไม่สำเร็จ')
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await page.screenshot({ path: 'test-results/appearance-conflict.png' })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.getByRole('button', { name: 'โหลดรูปแบบสีใหม่' }).click()
    await expect(page.getByRole('combobox', { name: 'รูปแบบสี' })).toHaveValue('system')
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await page.emulateMedia({ colorScheme: 'light' })
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
    await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('dark')
    await expect(page.getByRole('combobox', { name: 'รูปแบบสี' })).toBeEnabled()
    await page.getByRole('link', { name: 'ผู้ใช้งาน', exact: true }).click()
    await page.getByRole('button', { name: 'เพิ่มผู้ใช้', exact: true }).click()
    const editor = page.getByRole('dialog', { name: 'เพิ่มผู้ใช้' })
    await editor.getByLabel('ชื่อผู้ใช้').fill('cashier')
    await editor.getByLabel('รหัสผ่านเริ่มต้น').fill('cashier secure password')
    await editor.getByRole('checkbox', { name: 'finance finance' }).check()
    await editor.getByRole('button', { name: 'บันทึกผู้ใช้' }).click()
    await expect(page.getByRole('cell', { name: 'cashier', exact: true })).toBeVisible()
    await page.getByRole('link', { name: 'บทบาทและสิทธิ์', exact: true }).click()
    await page.getByRole('button', { name: 'เพิ่มบทบาท', exact: true }).click()
    const roleEditor = page.getByRole('dialog', { name: 'เพิ่มบทบาท' })
    await roleEditor.getByLabel('รหัสบทบาท').fill('office_readonly')
    await roleEditor.getByLabel('ชื่อบทบาท').fill('เจ้าหน้าที่อ่านอย่างเดียว')
    await roleEditor.getByRole('checkbox', { name: 'ดูข้อมูลโรงเรียน school.read' }).check()
    await roleEditor.getByRole('button', { name: 'บันทึกบทบาท' }).click()
    await expect(page.getByRole('cell', { name: 'office_readonly' })).toBeVisible()
    await page.screenshot({ path: 'test-results/workspace.png' })
    for (const [width, height] of [
      [1280, 720],
      [1920, 1080],
    ] as const) {
      await app.evaluate(
        ({ BrowserWindow }, size) =>
          BrowserWindow.getAllWindows()[0]!.setSize(size.width, size.height),
        { width, height },
      )
      await expect(page.getByRole('heading', { name: 'บทบาทและสิทธิ์' })).toBeVisible()
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true)
      await page.screenshot({ path: `test-results/workspace-${width}.png` })
    }
    expect(rendererErrors).toEqual([])
    await page.getByRole('button', { name: 'เมนูผู้ใช้' }).click()
    await page.getByRole('menuitem', { name: 'ออกจากระบบ' }).click()
    await expect(page.getByRole('heading', { name: 'เข้าสู่ระบบ' })).toBeVisible()
    await expect(page.getByRole('combobox', { name: 'รูปแบบสี' })).toHaveValue('light')
  } finally {
    await app.close()
  }
  const restarted = await launch()
  try {
    const page = await restarted.firstWindow()
    await expect(page.getByRole('heading', { name: 'เข้าสู่ระบบ' })).toBeVisible()
    await page.getByLabel('ชื่อผู้ใช้').fill('admin')
    await page.getByLabel('รหัสผ่าน', { exact: false }).fill('desktop secure password')
    await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
    await expect(page.getByLabel('ชื่อโรงเรียน (ไทย)')).toHaveValue('โรงเรียนทดสอบที่แก้ไขแล้ว')
    await expect(page.getByLabel('โทรศัพท์', { exact: true })).toHaveValue('020333333')
    await expect(page.getByRole('combobox', { name: 'รูปแบบสี' })).toHaveValue('dark')
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    expect(
      await page.evaluate(async () => {
        const current = await window.school.auth.current()
        if (!current.success || !current.data) throw Error('missing session')
        return window.school.appearance.get({ userId: current.data.id })
      }),
    ).toMatchObject({ success: true, data: { theme: 'dark' } })
  } finally {
    await restarted.close()
    rmSync(root, { recursive: true, force: true })
  }
})
