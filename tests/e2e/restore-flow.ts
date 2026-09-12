import { expect, type ElectronApplication, type Page } from '@playwright/test'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { setupInput } from '../fixtures'
export async function restoreFlow(app: ElectronApplication, page: Page, folder: string) {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.setViewportSize({ width: 1280, height: 720 })
  const file = join(
    folder,
    'backups',
    readdirSync(join(folder, 'backups')).find((name) => name.startsWith('manual-'))!,
  )
  expect(
    await page.evaluate(async () => {
      const result = await window.school.school.get()
      if (!result.success) throw Error('school missing')
      const { code, nameEn, address, phone, email, updatedAt } = result.data
      return window.school.school.update({
        code,
        nameTh: 'ข้อมูลล่าสุดก่อนกู้คืนจริง',
        nameEn: nameEn ?? '',
        address: address ?? '',
        phone: phone ?? '',
        email: email ?? '',
        expectedUpdatedAt: updatedAt,
      })
    }),
  ).toMatchObject({ success: true })
  await page.getByRole('link', { name: 'กู้คืนข้อมูล', exact: true }).click()
  await app.evaluate(({ dialog }) => {
    dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] })
  })
  await page.getByRole('button', { name: 'เลือกไฟล์สำรองเพื่อตรวจสอบ' }).click()
  await expect(page.getByRole('status')).toContainText('ข้อมูลเดิมไม่เปลี่ยนแปลง')
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
  }, file)
  await page.getByRole('button', { name: 'เลือกไฟล์สำรองเพื่อตรวจสอบ' }).click()
  await expect(page.getByRole('heading', { name: 'ไฟล์ที่ผ่านการตรวจสอบ' })).toBeVisible()
  await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('light')
  await page.screenshot({ path: 'test-results/restore-light.png' })
  await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('dark')
  await page.screenshot({ path: 'test-results/restore-dark.png' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByRole('checkbox').check()
  await page.getByLabel('รหัสผ่านปัจจุบันของคุณ').fill(setupInput.admin.password)
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({ response: 0, checkboxChecked: false })
  })
  await page.getByRole('button', { name: 'ยืนยันกู้คืนด้วยรหัสผ่าน' }).click()
  await expect(page.getByRole('status')).toContainText('ยกเลิกยืนยันแล้ว')
  expect(await page.evaluate(() => window.school.system.status())).toMatchObject({
    success: true,
    data: { schoolName: 'ข้อมูลล่าสุดก่อนกู้คืนจริง' },
  })
  await app.evaluate(
    ({ dialog, app }, marker) => {
      dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false })
      // Verify relaunch was scheduled; the supervisor owns the replacement process.
      app.relaunch = () => {
        process.getBuiltinModule('fs').writeFileSync(marker, 'scheduled')
      }
    },
    join(folder, 'relaunch-requested'),
  )
  await page.getByLabel('รหัสผ่านปัจจุบันของคุณ').fill('incorrect password')
  await page.getByRole('button', { name: 'ยืนยันกู้คืนด้วยรหัสผ่าน' }).click()
  await expect(page.getByRole('alert')).toContainText('รหัสผ่านไม่ถูกต้อง')
  await expect(page.getByLabel('รหัสผ่านปัจจุบันของคุณ')).toHaveValue('')
  // Wait the documented one-second password backoff, not an arbitrary UI readiness delay.
  await new Promise((resolve) => setTimeout(resolve, 1100))
  await page.getByLabel('รหัสผ่านปัจจุบันของคุณ').fill(setupInput.admin.password)
  await Promise.all([
    app.waitForEvent('close'),
    page.getByRole('button', { name: 'ยืนยันกู้คืนด้วยรหัสผ่าน' }).click(),
  ])
  expect(existsSync(join(folder, 'relaunch-requested'))).toBe(true)
  expect(errors).toEqual([])
}
export async function restoreFailureFlow(app: ElectronApplication, page: Page, folder: string) {
  expect(
    await page.evaluate(async () => {
      const result = await window.school.school.get()
      if (!result.success) throw Error('school missing')
      const { code, nameEn, address, phone, email, updatedAt } = result.data
      return window.school.school.update({
        code,
        nameTh: 'ข้อมูลเดิมหลังข้อผิดพลาด',
        nameEn: nameEn ?? '',
        address: address ?? '',
        phone: phone ?? '',
        email: email ?? '',
        expectedUpdatedAt: updatedAt,
      })
    }),
  ).toMatchObject({ success: true })
  const file = join(
    folder,
    'backups',
    readdirSync(join(folder, 'backups')).find((name) => name.startsWith('manual-'))!,
  )
  await page.getByRole('link', { name: 'กู้คืนข้อมูล', exact: true }).click()
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
  }, file)
  await page.getByRole('button', { name: 'เลือกไฟล์สำรองเพื่อตรวจสอบ' }).click()
  await expect(page.getByRole('heading', { name: 'ไฟล์ที่ผ่านการตรวจสอบ' })).toBeVisible()
  await page.getByRole('checkbox').check()
  await page.getByLabel('รหัสผ่านปัจจุบันของคุณ').fill(setupInput.admin.password)
  const journal = join(folder, 'restore-journal.json')
  const saved = await app.evaluate(
    ({ dialog, app }, { journal, folder }) => {
      const fs = process.getBuiltinModule('fs'),
        saved = fs.readFileSync(journal, 'utf8')
      // Fixture fault only: fail journal publication after the controller closes SQLite.
      fs.writeFileSync(journal, '{invalid')
      dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false })
      dialog.showErrorBox = (title) => {
        fs.writeFileSync(`${folder}/restore-error-notice`, title)
      }
      app.relaunch = () => {
        fs.writeFileSync(`${folder}/error-relaunch-requested`, 'scheduled')
      }
      return saved
    },
    { journal, folder },
  )
  await Promise.all([
    app.waitForEvent('close'),
    page.getByRole('button', { name: 'ยืนยันกู้คืนด้วยรหัสผ่าน' }).click(),
  ])
  expect(existsSync(join(folder, 'restore-error-notice'))).toBe(true)
  expect(existsSync(join(folder, 'error-relaunch-requested'))).toBe(true)
  // Remove only this test's injected fault, restoring the original known terminal record.
  return { journal, saved }
}
