import { expect, type Page } from '@playwright/test'
export async function gradesFlow(page: Page) {
  await page.getByRole('button', { name: 'แก้ไข สอบย่อย', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('checkbox', { name: 'เปิดใช้งานรายการประเมิน', exact: true }).check()
  await dialog.getByRole('button', { name: 'บันทึกรายการประเมิน', exact: true }).click()
  await expect(page.getByText('น้ำหนักรวม 100.00 / 100%', { exact: true })).toBeVisible()
  await openGrades(page)
  await page.getByLabel('วันอ้างอิงรายชื่อ', { exact: true }).fill('2026-06-01')
  await page.getByRole('button', { name: 'สร้างใบคะแนน สอบย่อย', exact: true }).click()
  await expect(page.getByLabel('คะแนน AT001', { exact: true })).toHaveValue('')
  await page.getByLabel('คะแนน AT001', { exact: true }).fill('1e')
  await page.getByRole('button', { name: 'บันทึกคะแนน', exact: true }).click()
  await expect(page.getByLabel('คะแนน AT001', { exact: true })).toHaveValue('1e')
  expect(
    await page
      .getByLabel('คะแนน AT001', { exact: true })
      .evaluate((node) => (node as HTMLInputElement).checkValidity()),
  ).toBe(false)
  await page.getByLabel('คะแนน AT001', { exact: true }).fill('20')
  await page.getByLabel('คะแนน AT001', { exact: true }).press('Tab')
  await expect(page.getByLabel('คะแนน AT002', { exact: true })).toBeFocused()
  await page.getByLabel('คะแนน AT002', { exact: true }).fill('10')
  await page.getByRole('button', { name: 'บันทึกคะแนน', exact: true }).click()
  await expect(page.getByLabel('คะแนน AT001', { exact: true })).toHaveValue('20.00')
  await page.screenshot({ path: 'test-results/score-entry.png' })
  await page.getByRole('button', { name: 'กลับรายวิชา', exact: true }).click()
  await page.getByRole('button', { name: 'สร้างใบคะแนน ปลายภาค', exact: true }).click()
  await page.getByRole('button', { name: 'บันทึกคะแนน', exact: true }).click()
  await expect(page.getByLabel('คะแนน AT001', { exact: true })).toHaveValue('')
  await page.getByRole('button', { name: 'กลับรายวิชา', exact: true }).click()
  await page.getByRole('button', { name: 'ตรวจสอบก่อนสรุปผล', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('คะแนนครบ')
  await page.getByRole('button', { name: 'เปิดใบคะแนน ปลายภาค', exact: true }).click()
  await page.getByLabel('คะแนน AT001', { exact: true }).fill('15')
  await page.getByLabel('คะแนน AT002', { exact: true }).fill('10')
  await page.getByRole('button', { name: 'บันทึกคะแนน', exact: true }).click()
  await expect(page.getByLabel('คะแนน AT001', { exact: true })).toHaveValue('15.00')
  await page.getByRole('button', { name: 'กลับรายวิชา', exact: true }).click()
  await page.getByRole('button', { name: 'ตรวจสอบก่อนสรุปผล', exact: true }).click()
  await expect(
    page
      .getByRole('table', { name: 'ผลการเรียน', exact: true })
      .getByRole('cell', { name: 'A', exact: true }),
  ).toBeVisible()
  page.once('dialog', (dialog) => void dialog.accept())
  await page.getByRole('button', { name: 'ยืนยันสรุปผลการเรียน', exact: true }).click()
  await expect(page.getByText('สรุปผลแล้ว', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'เปิดใบคะแนน สอบย่อย', exact: true }).click()
  await expect(page.getByRole('button', { name: 'บันทึกคะแนน', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'กลับรายวิชา', exact: true }).click()
  await page.getByLabel('เหตุผลเปิดแก้ไขผลการเรียน', { exact: true }).fill('แก้คะแนนตามหลักฐาน')
  await page.getByRole('button', { name: 'เปิดแก้ไขผลการเรียน', exact: true }).click()
  await page.getByRole('button', { name: 'เปิดใบคะแนน สอบย่อย', exact: true }).click()
  await page.getByLabel('คะแนน AT001', { exact: true }).fill('0')
  await page.getByRole('button', { name: 'บันทึกคะแนน', exact: true }).click()
  await expect(page.getByLabel('คะแนน AT001', { exact: true })).toHaveValue('0.00')
  await page.getByRole('button', { name: 'กลับรายวิชา', exact: true }).click()
  await page.getByRole('button', { name: 'ตรวจสอบก่อนสรุปผล', exact: true }).click()
  await expect(
    page
      .getByRole('table', { name: 'ผลการเรียน', exact: true })
      .getByRole('cell', { name: 'F', exact: true }),
  ).toBeVisible()
  page.once('dialog', (dialog) => void dialog.accept())
  await page.getByRole('button', { name: 'ยืนยันสรุปผลการเรียน', exact: true }).click()
  await expect(page.getByText('สรุปผลแล้ว', { exact: true })).toBeVisible()
  await assertGradeRevisions(page)
  await page
    .getByRole('heading', { name: 'คะแนนและผลการเรียน', exact: true })
    .scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'test-results/grades-overview.png' })
  await page
    .getByRole('heading', { name: 'ผลการเรียน ณ 2026-06-01', exact: true })
    .scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'test-results/grades-finalized.png' })
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('dark')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: 'test-results/grades-dark-1280.png' })
  await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('light')
}
export async function openGrades(page: Page) {
  await page.getByRole('link', { name: 'คะแนนและผลการเรียน', exact: true }).click()
  await page
    .getByRole('combobox', { name: 'รายวิชา', exact: true })
    .selectOption({ label: 'MATH-2569-P1 คณิตศาสตร์ ป.1/1 2569 ภาคเรียนที่ 1' })
}
export async function assertGradeRevisions(page: Page) {
  const buttons = page.getByRole('button', { name: 'ดูผลฉบับนี้', exact: true })
  await expect(buttons).toHaveCount(2)
  await buttons.first().click()
  await expect(
    page.getByText('ฉบับที่ 1 · ฉบับก่อนเปิดแก้ไข ไม่ใช่ผลปัจจุบัน', { exact: true }),
  ).toBeVisible()
  await expect(
    page
      .getByRole('table', { name: 'ผลการเรียน', exact: true })
      .getByRole('cell', { name: 'A', exact: true }),
  ).toBeVisible()
  await buttons.last().click()
  await expect(
    page
      .getByRole('table', { name: 'ผลการเรียน', exact: true })
      .getByRole('cell', { name: 'F', exact: true }),
  ).toBeVisible()
}
