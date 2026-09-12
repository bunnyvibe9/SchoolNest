import { expect, type Page } from '@playwright/test'
import { readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
export async function backupFlow(page: Page, folder: string) {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.getByRole('link', { name: 'สำรองข้อมูล', exact: true }).click()
  await expect
    .poll(async () => {
      const result = await page.evaluate(() => window.school.backups.status())
      return result.success && !result.data.busy
    })
    .toBe(true)
  await page.getByRole('button', { name: 'โหลดสถานะใหม่', exact: true }).click()
  await expect(page.getByRole('button', { name: 'สำรองเดี๋ยวนี้', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: 'สำรองเดี๋ยวนี้', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('สำรองสำเร็จ:')
  expect(readdirSync(join(folder, 'backups')).some((name) => name.startsWith('auto-'))).toBe(true)
  const file = readdirSync(join(folder, 'backups')).find((name) => name.startsWith('manual-'))!
  expect(file).toBeTruthy()
  const path = join(folder, 'backups', file),
    snapshot = new DatabaseSync(path, { readOnly: true })
  try {
    expect(snapshot.prepare('PRAGMA integrity_check').get()).toMatchObject({
      integrity_check: 'ok',
    })
    expect(snapshot.prepare('PRAGMA journal_mode').get()).toMatchObject({ journal_mode: 'delete' })
    expect(snapshot.prepare('PRAGMA foreign_key_check').all()).toEqual([])
    expect(
      snapshot
        .prepare(
          "SELECT student_code FROM student WHERE student_code IN ('000045','000046') ORDER BY student_code",
        )
        .all(),
    ).toEqual([{ student_code: '000045' }, { student_code: '000046' }])
  } finally {
    snapshot.close()
  }
  expect(existsSync(`${path}-wal`)).toBe(false)
  page.once('dialog', (dialog) => void dialog.dismiss())
  await page.getByRole('button', { name: 'ปิดการสำรองอัตโนมัติ', exact: true }).click()
  expect(await page.evaluate(() => window.school.backups.status())).toMatchObject({
    success: true,
    data: { policy: { enabled: true } },
  })
  page.once('dialog', (dialog) => void dialog.accept())
  await page.getByRole('button', { name: 'ปิดการสำรองอัตโนมัติ', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('ปิดการสำรองอัตโนมัติอยู่')
  expect(await page.evaluate(() => window.school.backups.status())).toMatchObject({
    success: true,
    data: { policy: { enabled: false } },
  })
  const live = new DatabaseSync(join(folder, 'school.db'), { readOnly: true })
  try {
    expect(live.prepare("SELECT value FROM app_setting WHERE key='backup.enabled'").get()).toEqual({
      value: 'false',
    })
  } finally {
    live.close()
  }
  await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('light')
  await page.screenshot({ path: 'test-results/backups-light.png' })
  await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('dark')
  await page.screenshot({ path: 'test-results/backups-dark.png' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  page.once('dialog', (dialog) => void dialog.accept())
  await page.getByRole('button', { name: 'เปิดการสำรองอัตโนมัติ', exact: true }).click()
  await expect(
    page.getByRole('button', { name: 'ปิดการสำรองอัตโนมัติ', exact: true }),
  ).toBeVisible()
}
