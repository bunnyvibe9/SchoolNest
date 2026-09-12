import { expect, type Page } from '@playwright/test'
export async function auditFlow(page: Page) {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.getByRole('link', { name: 'ประวัติการเปลี่ยนแปลง', exact: true }).click()
  const result = await page.evaluate(() =>
    window.school.audit.list({ page: 1, pageSize: 25, search: '', action: '', actor: 'all' }),
  )
  expect(result.success).toBe(true)
  if (!result.success) throw Error('audit missing')
  expect(result.data.items.length).toBeGreaterThan(0)
  for (const item of result.data.items)
    expect(Object.keys(item).sort()).toEqual(
      ['id', 'userId', 'username', 'action', 'entityType', 'entityId', 'createdAt'].sort(),
    )
  if (result.data.total > 25) {
    await page.getByRole('button', { name: 'ถัดไป', exact: true }).click()
    await expect(page.getByRole('navigation', { name: 'แบ่งหน้าข้อมูล' })).toContainText('หน้า 2')
  }
  await page.getByLabel('การกระทำ (ตรงตัว)').fill('student.create')
  await page.getByRole('button', { name: 'ค้นหาประวัติ' }).click()
  await expect(
    page.getByRole('cell', { name: 'student.create', exact: true }).first(),
  ).toBeVisible()
  await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('light')
  await page.screenshot({ path: 'test-results/audit-light.png' })
  await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('dark')
  await page.screenshot({ path: 'test-results/audit-dark.png' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByLabel('ค้นหาข้อมูลสรุป').fill('does-not-exist-%_!')
  await page.getByRole('button', { name: 'ค้นหาประวัติ' }).click()
  await expect(page.getByRole('navigation', { name: 'แบ่งหน้าข้อมูล' })).toContainText('0 รายการ')
}
