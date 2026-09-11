import { expect, type Page } from '@playwright/test'
export async function timetableExceptionsFlow(page: Page) {
  const open = () =>
    page.getByRole('button', { name: 'ข้อยกเว้น MATH-2569-P1 09:00', exact: true }).click()
  await open()
  let dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'เพิ่มข้อยกเว้น', exact: true }).click()
  await dialog.getByLabel('วันที่ปรับตาราง').fill('2026-06-08')
  await dialog.getByLabel('เหตุผลการเปลี่ยนแปลง').fill('กิจกรรมโรงเรียน')
  await dialog.getByRole('button', { name: 'บันทึกข้อยกเว้น', exact: true }).click()
  await expect(dialog.getByRole('cell', { name: 'งดเรียน', exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: 'ปิด', exact: true }).click()
  await page.getByRole('link', { name: 'การเข้าเรียน', exact: true }).click()
  await page.getByRole('button', { name: 'สร้างคาบเช็กชื่อ', exact: true }).click()
  dialog = page.getByRole('dialog')
  await dialog.getByLabel('วันที่เช็กชื่อ').fill('2026-06-08')
  const picker = dialog.getByRole('combobox', { name: 'ตารางเรียน', exact: false })
  await expect(picker).toBeEnabled()
  await expect(picker.locator('option')).toHaveCount(1)
  page.once('dialog', (d) => void d.accept())
  await dialog.getByRole('button', { name: 'ปิด', exact: true }).click()
  await page.getByRole('link', { name: 'ตารางเรียน', exact: true }).click()
  await open()
  dialog = page.getByRole('dialog')
  for (const mode of ['override', 'restore', 'override']) {
    await dialog.getByRole('button', { name: 'แก้ไขข้อยกเว้น 2026-06-08', exact: true }).click()
    await dialog.getByLabel('รายการปรับตาราง').selectOption(mode)
    if (mode === 'override') {
      await dialog.getByLabel('เวลาเริ่ม').fill('13:00')
      await dialog.getByLabel('เวลาสิ้นสุด').fill('14:00')
    }
    await dialog
      .getByLabel('เหตุผลการเปลี่ยนแปลง')
      .fill(mode === 'restore' ? 'กลับมาเรียนตามเดิม' : 'เลื่อนเวลาประชุมครู')
    if (mode === 'override') {
      await page.setViewportSize({ width: 1280, height: 720 })
      await page.screenshot({ path: 'test-results/timetable-exceptions-editor.png' })
    }
    await dialog.getByRole('button', { name: 'บันทึกข้อยกเว้น', exact: true }).click()
    await expect(
      dialog.getByRole('cell', {
        name: mode === 'restore' ? 'คืนตารางเดิม' : 'ปรับเวลา',
        exact: true,
      }),
    ).toBeVisible()
  }
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.screenshot({ path: 'test-results/timetable-exceptions-light.png' })
  await dialog.getByRole('button', { name: 'ปิด', exact: true }).click()
  await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('dark')
  await open()
  await page.screenshot({ path: 'test-results/timetable-exceptions-dark.png' })
  await page.getByRole('dialog').getByRole('button', { name: 'ปิด', exact: true }).click()
  await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('light')
  await page.getByRole('link', { name: 'การเข้าเรียน', exact: true }).click()
  await page.getByRole('button', { name: 'สร้างคาบเช็กชื่อ', exact: true }).click()
  dialog = page.getByRole('dialog')
  await dialog.getByLabel('วันที่เช็กชื่อ').fill('2026-06-08')
  await expect(
    dialog.getByRole('combobox', { name: 'ตารางเรียน', exact: false }).locator('option').last(),
  ).toContainText('13:00–14:00 · ปรับเวลาเฉพาะวัน')
  page.once('dialog', (d) => void d.accept())
  await dialog.getByRole('button', { name: 'ปิด', exact: true }).click()
}
