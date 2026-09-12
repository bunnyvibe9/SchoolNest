import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setupInput } from '../fixtures'
import { captureLoginDiagnostics } from './login-diagnostics'

test('keeps cold-start and repeated reload logins usable without retries', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'school-login-ui-'))
  const app = await electron.launch({
    args: ['.'],
    env: { ...process.env, SCHOOL_TEST_USER_DATA: folder },
  })
  const page = await app.firstWindow(),
    errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  try {
    await expect(page.getByRole('heading', { name: 'ยินดีต้อนรับ' })).toBeVisible()
    expect(
      await page.evaluate((input) => window.school.setup.complete(input), setupInput),
    ).toMatchObject({ success: true })
    for (let attempt = 0; attempt < 10; attempt++) {
      await page.reload()
      await page.getByLabel('ชื่อผู้ใช้').fill(setupInput.admin.username)
      await page.getByLabel('รหัสผ่าน', { exact: false }).fill(setupInput.admin.password)
      if (attempt === 9) {
        // Exercise the failure-capture path with filled credentials, checking that values stay out.
        await captureLoginDiagnostics(page, test.info(), folder)
        const attachment = test.info().attachments.find((item) => item.name === 'login-state.json')!
        expect(attachment).toBeTruthy()
        expect(attachment.path).toBeTruthy()
        const content = readFileSync(attachment.path!, 'utf8')
        expect(content).not.toContain(setupInput.admin.password)
        expect(JSON.parse(content)).toMatchObject({
          loginPresent: true,
          workspacePresent: false,
          inputs: expect.arrayContaining([
            { id: 'password', type: 'password', disabled: false, hasValue: true, valid: true },
          ]),
        })
      }
      await page.getByRole('button', { name: 'เข้าสู่ระบบ', exact: true }).click()
      await page.getByRole('link', { name: 'ครู', exact: true }).click({ timeout: 5000 })
      await expect(page.getByRole('button', { name: 'เพิ่มครู', exact: true })).toBeVisible()
      await page.getByRole('button', { name: 'เมนูผู้ใช้' }).click()
      await page.getByRole('menuitem', { name: 'ออกจากระบบ' }).click()
      await expect(page.getByRole('heading', { name: 'เข้าสู่ระบบ', exact: true })).toBeVisible()
    }
    expect(errors).toEqual([])
  } catch (cause) {
    await captureLoginDiagnostics(page, test.info(), folder)
    throw cause
  } finally {
    await app.close()
    rmSync(folder, { recursive: true, force: true })
  }
})
