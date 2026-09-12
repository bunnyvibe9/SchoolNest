import { captureLoginDiagnostics } from './login-diagnostics'
import { timetableExceptionsFlow } from './timetable-exceptions-flow'
import { gradesFlow, openGrades, assertGradeRevisions } from './grades-flow'
import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setupInput } from '../fixtures'

test('manages academics, attendance, assessments and finalized grades through desktop forms', async () => {
  test.setTimeout(60000)
  const folder = mkdtempSync(join(tmpdir(), 'school-academic-ui-'))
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
    try {
      await page.getByLabel('ชื่อผู้ใช้').fill(setupInput.admin.username)
      await page.getByLabel('รหัสผ่าน', { exact: false }).fill(setupInput.admin.password)
      await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
      // Bound this checkpoint so diagnostics run before the whole test deadline.
      await page.getByRole('link', { name: 'ครู', exact: true }).click({ timeout: 5000 })
    } catch (cause) {
      await captureLoginDiagnostics(page, test.info(), folder)
      throw cause
    }
    await page.getByRole('button', { name: 'เพิ่มครู', exact: true }).click()
    let dialog = page.getByRole('dialog')
    await dialog.getByLabel('รหัสบุคลากร').fill('T001')
    await dialog.locator('#academic-firstName').fill('สมชาย')
    await dialog.locator('#academic-lastName').fill('ใจดี')
    await dialog.getByRole('button', { name: 'บันทึก', exact: true }).click()
    await expect(page.getByRole('cell', { name: 'T001', exact: true })).toBeVisible()
    await page.getByRole('link', { name: 'ระดับชั้น', exact: true }).click()
    await page.getByRole('button', { name: 'เพิ่มระดับชั้น' }).click()
    dialog = page.getByRole('dialog')
    await dialog.locator('#academic-code').fill('P1')
    await dialog.locator('#academic-nameTh').fill('ป.1')
    await dialog.getByRole('button', { name: 'บันทึก', exact: true }).click()
    await expect(page.getByRole('cell', { name: 'P1', exact: true })).toBeVisible()
    await page.getByRole('link', { name: 'ห้องเรียน', exact: true }).click()
    await page.getByRole('button', { name: 'เพิ่มห้องเรียน' }).click()
    dialog = page.getByRole('dialog')
    await dialog.locator('#academic-code').fill('P1-1')
    await dialog.getByLabel('ชื่อห้องเรียน').fill('ป.1/1')
    await dialog
      .getByRole('combobox', { name: 'ปีการศึกษา', exact: true })
      .selectOption({ label: '2569' })
    await dialog
      .getByRole('combobox', { name: 'ระดับชั้น', exact: true })
      .selectOption({ label: 'P1 ป.1' })
    await dialog
      .getByRole('combobox', { name: 'ครูประจำชั้น', exact: true })
      .selectOption({ label: 'T001 สมชาย ใจดี' })
    await dialog.getByRole('button', { name: 'บันทึก', exact: true }).click()
    await expect(page.getByRole('cell', { name: 'P1-1', exact: true })).toBeVisible()
    await page.getByRole('link', { name: 'วิชา', exact: true }).click()
    await page.getByRole('button', { name: 'เพิ่มวิชา', exact: true }).click()
    dialog = page.getByRole('dialog')
    await dialog.locator('#academic-code').fill('MATH')
    await dialog.locator('#academic-nameTh').fill('คณิตศาสตร์')
    await dialog.getByRole('button', { name: 'บันทึก', exact: true }).click()
    await expect(page.getByRole('cell', { name: 'MATH', exact: true })).toBeVisible()
    await page.getByRole('link', { name: 'รายวิชาที่เปิดสอน', exact: true }).click()
    await page.getByRole('button', { name: 'เพิ่มรายวิชาที่เปิดสอน' }).click()
    dialog = page.getByRole('dialog')
    await dialog.locator('#academic-code').fill('MATH-2569-P1')
    await dialog
      .getByRole('combobox', { name: 'ภาคเรียน', exact: true })
      .selectOption({ label: 'ภาคเรียนที่ 1 2569' })
    await dialog
      .getByRole('combobox', { name: 'วิชา', exact: true })
      .selectOption({ label: 'MATH คณิตศาสตร์' })
    await dialog
      .getByRole('combobox', { name: 'ห้องเรียน', exact: true })
      .selectOption({ label: 'P1-1 ป.1/1 2569' })
    await dialog.getByRole('button', { name: 'เพิ่มผู้สอน' }).click()
    await dialog
      .getByRole('combobox', { name: 'ครูผู้สอน 1', exact: true })
      .selectOption({ label: 'T001 สมชาย ใจดี' })
    await dialog.getByRole('button', { name: 'บันทึก', exact: true }).click()
    await expect(
      page.getByRole('cell', { name: 'MATH-2569-P1', exact: true }).first(),
    ).toBeVisible()
    const stored = await page.evaluate(() =>
      window.school.academics.course.findAll({ page: 1, pageSize: 25, search: '' }),
    )
    expect(stored).toMatchObject({
      success: true,
      data: { total: 1, items: [{ data: { teachers: [{ role: 'main' }] } }] },
    })
    await expect(page.getByRole('cell', { name: 'คณิตศาสตร์', exact: true })).toBeVisible()
    await page
      .getByRole('combobox', { name: 'กรองภาคเรียน', exact: true })
      .selectOption({ label: 'ภาคเรียนที่ 1 2569' })
    await expect(page.getByRole('cell', { name: 'MATH-2569-P1', exact: true })).toBeVisible()
    await page.screenshot({ path: 'test-results/academic-courses.png' })
    for (const theme of ['light', 'dark']) {
      await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption(theme)
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
      for (const [width, height] of [
        [1280, 720],
        [1440, 900],
        [1920, 1080],
      ]) {
        await app.evaluate(
          ({ BrowserWindow }, size) =>
            BrowserWindow.getAllWindows()[0]!.setSize(size[0]!, size[1]!),
          [width!, height!],
        )
        await expect(page.getByRole('button', { name: 'เมนูผู้ใช้' })).toBeVisible()
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
          true,
        )
        await page.screenshot({ path: `test-results/primer-${theme}-${width}.png` })
      }
    }
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await expect(page.getByRole('cell', { name: 'คณิตศาสตร์', exact: true })).toBeVisible()
    await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('system')
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(
      await page.evaluate(() =>
        matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
      ),
    )
    await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('light')
    await page.getByRole('link', { name: 'ตารางเรียน', exact: true }).click()
    await page.getByRole('button', { name: 'เพิ่มตารางเรียน', exact: true }).click()
    dialog = page.getByRole('dialog')
    await dialog
      .getByRole('combobox', { name: 'รายวิชา', exact: true })
      .selectOption({ label: 'MATH-2569-P1 คณิตศาสตร์ ป.1/1 2569 ภาคเรียนที่ 1' })
    await dialog.getByRole('button', { name: 'บันทึกตารางเรียน', exact: true }).click()
    await expect(page.getByText('09:00–10:00', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'เพิ่มตารางเรียน', exact: true }).click()
    dialog = page.getByRole('dialog')
    await dialog
      .getByRole('combobox', { name: 'รายวิชา', exact: true })
      .selectOption({ label: 'MATH-2569-P1 คณิตศาสตร์ ป.1/1 2569 ภาคเรียนที่ 1' })
    await dialog.getByRole('button', { name: 'บันทึกตารางเรียน', exact: true }).click()
    await expect(dialog.getByRole('alert')).toContainText('ทับซ้อน')
    await dialog.getByLabel('เวลาเริ่ม', { exact: false }).fill('10:00')
    await dialog.getByLabel('เวลาสิ้นสุด', { exact: false }).fill('11:00')
    await dialog.getByRole('button', { name: 'บันทึกตารางเรียน', exact: true }).click()
    await expect(page.getByText('10:00–11:00', { exact: true })).toBeVisible()
    await page
      .getByRole('button', { name: 'แก้ไขตารางเรียน MATH-2569-P1 10:00', exact: true })
      .click()
    dialog = page.getByRole('dialog')
    await dialog.getByRole('checkbox', { name: 'เปิดใช้งานตารางเรียน' }).uncheck()
    await dialog.getByRole('button', { name: 'บันทึกตารางเรียน', exact: true }).click()
    await expect(page.getByText('10:00–11:00', { exact: true })).toHaveCount(0)
    await page.reload()
    await expect(page.getByText('09:00–10:00', { exact: true })).toBeVisible()
    await page.getByRole('combobox', { name: 'สถานะตารางเรียน' }).selectOption('all')
    await page.getByRole('button', { name: 'ค้นหา', exact: true }).click()
    await expect(page.getByText('10:00–11:00', { exact: true })).toBeVisible()
    await page.screenshot({ path: 'test-results/timetable.png' })
    await page.evaluate(async () => {
      const offerings = await window.school.academics.course.findAll({
        page: 1,
        pageSize: 25,
        search: '',
      })
      const years = await window.school.academics.year.findAll({
        page: 1,
        pageSize: 25,
        search: '',
      })
      if (!offerings.success || !years.success) throw Error('academic fixture')
      const course = offerings.data.items[0]!
      if (course.kind !== 'course') throw Error('course')
      for (const code of ['AT001', 'AT002']) {
        const pupil = await window.school.students.save({
          data: {
            studentCode: code,
            prefix: '',
            firstName: code === 'AT001' ? 'สมชาย' : 'สมหญิง',
            lastName: 'เช็กชื่อ',
            firstNameEn: '',
            lastNameEn: '',
            nickname: '',
            nationalId: '',
            birthDate: null,
            gender: 'unspecified',
            phone: '',
            email: '',
            address: '',
            admissionDate: '2026-05-01',
            status: 'studying',
            active: true,
          },
          guardians: [],
        })
        if (!pupil.success) throw Error('student fixture')
        const enrollment = await window.school.enrollments.create({
          studentId: pupil.data.id,
          academicYearId: years.data.items[0]!.id,
          classroomId: course.data.classroomId,
          startDate: '2026-05-01',
        })
        if (!enrollment.success) throw Error('enrollment fixture')
      }
    })
    await timetableExceptionsFlow(page)
    await page.getByRole('link', { name: 'การเข้าเรียน', exact: true }).click()
    await page.getByRole('button', { name: 'สร้างคาบเช็กชื่อ', exact: true }).click()
    dialog = page.getByRole('dialog')
    await dialog.getByLabel('วันที่เช็กชื่อ').fill('2026-06-01')
    await dialog
      .getByRole('combobox', { name: 'ตารางเรียน', exact: false })
      .selectOption({ index: 1 })
    await dialog.getByRole('button', { name: 'สร้างคาบเช็กชื่อ', exact: true }).click()
    await expect(
      page.getByRole('heading', { name: 'บันทึกการเข้าเรียน', exact: true }),
    ).toBeVisible()
    await expect(page.getByRole('button', { name: 'บันทึกสมบูรณ์', exact: true })).toBeDisabled()
    await page.getByRole('combobox', { name: 'สถานะ AT001', exact: true }).selectOption('absent')
    await page.getByRole('button', { name: 'บันทึกฉบับร่าง', exact: true }).click()
    await expect(page.getByRole('combobox', { name: 'สถานะ AT001', exact: true })).toHaveValue(
      'absent',
    )
    await page.getByRole('button', { name: 'ระบุช่องว่างเป็นมาเรียน', exact: true }).click()
    await expect(page.getByRole('combobox', { name: 'สถานะ AT001', exact: true })).toHaveValue(
      'absent',
    )
    await page.getByRole('button', { name: 'บันทึกสมบูรณ์', exact: true }).click()
    await expect(page.getByRole('button', { name: 'บันทึกสมบูรณ์', exact: true })).toHaveCount(0)
    await page.getByLabel('เหตุผลสำหรับเปิดแก้ไขหรือยกเลิก').fill('ได้รับใบรับรองเพิ่มเติม')
    await page.getByRole('button', { name: 'เปิดแก้ไข', exact: true }).click()
    await page.getByRole('combobox', { name: 'สถานะ AT001', exact: true }).selectOption('excused')
    await page.getByRole('button', { name: 'บันทึกสมบูรณ์', exact: true }).click()
    await expect(page.getByRole('cell', { name: 'ลา', exact: true })).toBeVisible()
    await page.screenshot({ path: 'test-results/attendance.png' })
    await page.getByLabel('เหตุผลสำหรับเปิดแก้ไขหรือยกเลิก').fill('คาบเรียนถูกยกเลิก')
    page.once('dialog', (dialog) => void dialog.accept())
    await page.getByRole('button', { name: 'ยกเลิกคาบเรียน', exact: true }).click()
    await expect(page.getByText('ยกเลิก', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'กลับรายการ', exact: true }).click()
    await page.reload()
    await page.getByRole('button', { name: 'เปิดคาบ 2026-06-01 09:00', exact: true }).click()
    await expect(page.getByRole('cell', { name: 'ลา', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'บันทึกสมบูรณ์', exact: true })).toHaveCount(0)
    await page.getByRole('link', { name: 'ภาพรวมโรงเรียน', exact: true }).click()
    await expect(
      page.getByRole('table', { name: 'ภาพรวมนักเรียน' }).getByRole('cell').first(),
    ).toHaveText('2')
    await expect(
      page.getByRole('table', { name: 'ภาพรวมผลการเรียน' }).getByRole('cell'),
    ).toHaveText(['1', '0', '1'])
    await expect(page.getByRole('table', { name: 'ภาพรวมการเงิน' }).getByRole('cell')).toHaveText([
      '0.00',
      '0.00',
      '0.00',
    ])
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.screenshot({ path: 'test-results/dashboard-light.png' })
    await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('dark')
    await page.screenshot({ path: 'test-results/dashboard-dark.png' })
    await page.getByRole('button', { name: 'โหลดภาพรวมใหม่', exact: true }).click()
    await expect(
      page.getByRole('table', { name: 'ภาพรวมนักเรียน' }).getByRole('cell').first(),
    ).toHaveText('2')
    await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('light')
    await page.getByRole('link', { name: 'ผู้ใช้งาน', exact: true }).click()
    await page.getByRole('button', { name: 'เพิ่มผู้ใช้', exact: true }).click()
    dialog = page.getByRole('dialog')
    await dialog.getByLabel('ชื่อผู้ใช้').fill('teacher.ui')
    await dialog.getByLabel('รหัสผ่านเริ่มต้น').fill('teacher UI secure password')
    await dialog
      .getByRole('combobox', { name: 'ประวัติบุคลากร', exact: true })
      .selectOption({ label: 'T001 สมชาย ใจดี' })
    await dialog.getByRole('checkbox', { name: 'teacher teacher', exact: true }).check()
    await dialog.getByRole('button', { name: 'บันทึกผู้ใช้', exact: true }).click()
    await expect(page.getByRole('cell', { name: 'teacher.ui', exact: true })).toBeVisible()
    const actions = page.getByRole('button', { name: 'การดำเนินการสำหรับ teacher.ui' })
    await actions.press('Enter')
    await expect(page.getByRole('menuitem', { name: 'แก้ไข', exact: true })).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(page.getByRole('menuitem', { name: 'เปลี่ยนรหัสผ่าน' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(actions).toBeFocused()
    await actions.click()
    await page.getByRole('menuitem', { name: 'แก้ไข', exact: true }).click()
    await expect(page.getByRole('dialog').getByLabel('ชื่อผู้ใช้')).toHaveValue('teacher.ui')
    await page.getByRole('dialog').getByRole('button', { name: 'ปิด', exact: true }).click()
    await page.getByRole('button', { name: 'เมนูผู้ใช้', exact: true }).click()
    await page.getByRole('menuitem', { name: 'ออกจากระบบ', exact: true }).click()
    await page.getByLabel('ชื่อผู้ใช้').fill('teacher.ui')
    await page.getByLabel('รหัสผ่าน', { exact: false }).fill('teacher UI secure password')
    await page.getByRole('button', { name: 'เข้าสู่ระบบ', exact: true }).click()
    await page.getByRole('link', { name: 'รายวิชาที่เปิดสอน', exact: true }).click()
    await expect(page.getByRole('cell', { name: 'คณิตศาสตร์', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'เพิ่มรายวิชาที่เปิดสอน' })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'ผู้ใช้งาน', exact: true })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'รายงานการเงิน', exact: true })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'ภาพรวมโรงเรียน', exact: true })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'สำรองข้อมูล', exact: true })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'กู้คืนข้อมูล', exact: true })).toHaveCount(0)
    await expect(
      page.getByRole('link', { name: 'ประวัติการเปลี่ยนแปลง', exact: true }),
    ).toHaveCount(0)
    expect(
      await page.evaluate(() =>
        window.school.audit.list({ page: 1, pageSize: 25, search: '', action: '', actor: 'all' }),
      ),
    ).toMatchObject({ success: false, error: { code: 'FORBIDDEN' } })
    expect(await page.evaluate(() => window.school.restores.open())).toMatchObject({
      success: false,
      error: { code: 'FORBIDDEN' },
    })
    expect(await page.evaluate(() => window.school.restores.latest())).toMatchObject({
      success: false,
      error: { code: 'FORBIDDEN' },
    })
    expect(await page.evaluate(() => window.school.restores.revealSafety())).toMatchObject({
      success: false,
      error: { code: 'FORBIDDEN' },
    })
    expect(
      await page.evaluate(() =>
        window.school.backups.savePolicy({
          enabled: false,
          expectedUpdatedAt: null,
          confirmed: true,
        }),
      ),
    ).toMatchObject({ success: false, error: { code: 'FORBIDDEN' } })
    expect(await page.evaluate(() => window.school.backups.create())).toMatchObject({
      success: false,
      error: { code: 'FORBIDDEN' },
    })
    await expect(page.getByRole('link', { name: 'นำเข้านักเรียน', exact: true })).toHaveCount(0)
    expect(await page.evaluate(() => window.school.imports.open())).toMatchObject({
      success: false,
      error: { code: 'FORBIDDEN' },
    })
    await expect(page.getByRole('link', { name: 'ส่งออกข้อมูล', exact: true })).toHaveCount(0)
    expect(
      await page.evaluate(
        async () =>
          (
            await window.school.exports.save({
              kind: 'students',
              format: 'csv',
              search: '',
              includeHistory: false,
            })
          ).success,
      ),
    ).toBe(false)
    expect(await page.evaluate(async () => (await window.school.dashboard.summary()).success)).toBe(
      false,
    )
    expect(await page.evaluate(async () => (await window.school.billing.report()).success)).toBe(
      false,
    )
    await page.getByRole('link', { name: 'ตารางเรียน', exact: true }).click()
    await expect(page.getByText('09:00–10:00', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'เพิ่มตารางเรียน', exact: true })).toHaveCount(0)
    await app.close()
    app = await electron.launch({
      args: ['.'],
      env: { ...process.env, SCHOOL_TEST_USER_DATA: folder },
    })
    page = await app.firstWindow()
    page.on('pageerror', (error) => errors.push(error.message))
    await page.getByLabel('ชื่อผู้ใช้').fill('teacher.ui')
    await page.getByLabel('รหัสผ่าน', { exact: false }).fill('teacher UI secure password')
    await page.getByRole('button', { name: 'เข้าสู่ระบบ', exact: true }).click()
    await page.getByRole('link', { name: 'ตารางเรียน', exact: true }).click()
    await page.getByRole('button', { name: 'ข้อยกเว้น MATH-2569-P1 09:00', exact: true }).click()
    await expect(
      page.getByRole('dialog').getByRole('cell', { name: 'ปรับเวลา', exact: true }),
    ).toBeVisible()
    await expect(
      page.getByRole('dialog').getByRole('button', { name: 'เพิ่มข้อยกเว้น', exact: true }),
    ).toHaveCount(0)
    await page.getByRole('dialog').getByRole('button', { name: 'ปิด', exact: true }).click()
    await page.getByRole('link', { name: 'การเข้าเรียน', exact: true }).click()
    await page.getByRole('button', { name: 'เปิดคาบ 2026-06-01 09:00', exact: true }).click()
    await expect(page.getByRole('cell', { name: 'ลา', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'บันทึกสมบูรณ์', exact: true })).toHaveCount(0)
    await page.getByRole('link', { name: 'รายการประเมิน', exact: true }).click()
    await page
      .getByRole('combobox', { name: 'รายวิชา', exact: true })
      .selectOption({ label: 'MATH-2569-P1 คณิตศาสตร์ ป.1/1 2569 ภาคเรียนที่ 1' })
    for (const [name, weight] of [
      ['สอบย่อย', '40'],
      ['ปลายภาค', '60'],
    ]) {
      await page.getByRole('button', { name: 'เพิ่มรายการประเมิน', exact: true }).click()
      dialog = page.getByRole('dialog')
      await dialog.getByLabel('ชื่อรายการประเมิน').fill(name!)
      await dialog.getByLabel('คะแนนเต็ม').fill('20')
      await dialog.getByLabel('น้ำหนัก (%)').fill(weight!)
      await dialog.getByRole('button', { name: 'บันทึกรายการประเมิน', exact: true }).click()
      await expect(page.getByRole('cell', { name: name!, exact: true })).toBeVisible()
    }
    await expect(page.getByText('น้ำหนักรวม 100.00 / 100%', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'เพิ่มรายการประเมิน', exact: true }).click()
    dialog = page.getByRole('dialog')
    await dialog.getByLabel('ชื่อรายการประเมิน').fill('รายการสำรอง')
    await dialog.getByLabel('น้ำหนัก (%)').fill('1')
    await dialog.getByRole('button', { name: 'บันทึกรายการประเมิน', exact: true }).click()
    await expect(dialog.getByRole('alert')).toContainText('100%')
    await dialog.getByRole('checkbox', { name: 'เปิดใช้งานรายการประเมิน', exact: true }).uncheck()
    await dialog.getByRole('button', { name: 'บันทึกรายการประเมิน', exact: true }).click()
    await expect(page.getByRole('cell', { name: 'รายการสำรอง', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'แก้ไข สอบย่อย', exact: true }).click()
    dialog = page.getByRole('dialog')
    await dialog.getByRole('checkbox', { name: 'เปิดใช้งานรายการประเมิน', exact: true }).uncheck()
    await dialog.getByRole('button', { name: 'บันทึกรายการประเมิน', exact: true }).click()
    await expect(page.getByText('น้ำหนักรวม 60.00 / 100%', { exact: true })).toBeVisible()
    await page.reload()
    await page
      .getByRole('combobox', { name: 'รายวิชา', exact: true })
      .selectOption({ label: 'MATH-2569-P1 คณิตศาสตร์ ป.1/1 2569 ภาคเรียนที่ 1' })
    await expect(page.getByText('น้ำหนักรวม 60.00 / 100%', { exact: true })).toBeVisible()
    await page.screenshot({ path: 'test-results/assessments.png' })
    await gradesFlow(page)
    await page.getByRole('link', { name: 'การเข้าเรียน', exact: true }).click()
    await page.getByRole('button', { name: 'สร้างคาบเช็กชื่อ', exact: true }).click()
    dialog = page.getByRole('dialog')
    await dialog.getByRole('checkbox', { name: 'คาบนอกตารางเรียน', exact: true }).check()
    await dialog.getByRole('combobox', { name: 'รายวิชา', exact: false }).selectOption({ index: 1 })
    await dialog.getByLabel('วันที่เช็กชื่อ').fill('2026-06-07')
    await dialog.getByLabel('เวลาเริ่ม').fill('13:00')
    await dialog.getByLabel('เวลาสิ้นสุด').fill('14:00')
    await dialog.getByLabel('เหตุผลคาบนอกตาราง').fill('สอนชดเชยวันอาทิตย์')
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.screenshot({ path: 'test-results/attendance-adhoc-create.png' })
    await dialog.getByRole('button', { name: 'สร้างคาบเช็กชื่อ', exact: true }).click()
    await expect(
      page.getByText('เหตุผลคาบนอกตาราง: สอนชดเชยวันอาทิตย์', { exact: true }),
    ).toBeVisible()
    await page.getByRole('button', { name: 'ระบุช่องว่างเป็นมาเรียน', exact: true }).click()
    await page.getByRole('button', { name: 'บันทึกสมบูรณ์', exact: true }).click()
    await expect(page.getByRole('button', { name: 'บันทึกสมบูรณ์', exact: true })).toHaveCount(0)
    await app.close()
    app = await electron.launch({
      args: ['.'],
      env: { ...process.env, SCHOOL_TEST_USER_DATA: folder },
    })
    page = await app.firstWindow()
    page.on('pageerror', (error) => errors.push(error.message))
    await page.getByLabel('ชื่อผู้ใช้').fill('teacher.ui')
    await page.getByLabel('รหัสผ่าน', { exact: false }).fill('teacher UI secure password')
    await page.getByRole('button', { name: 'เข้าสู่ระบบ', exact: true }).click()
    await openGrades(page)
    await assertGradeRevisions(page)
    await page.getByRole('link', { name: 'การเข้าเรียน', exact: true }).click()
    await page.getByRole('button', { name: 'เปิดคาบ 2026-06-07 13:00', exact: true }).click()
    await expect(
      page.getByText('เหตุผลคาบนอกตาราง: สอนชดเชยวันอาทิตย์', { exact: true }),
    ).toBeVisible()
    await expect(page.getByRole('cell', { name: 'มาเรียน', exact: true })).toHaveCount(2)
    await page.getByRole('combobox', { name: 'รูปแบบสี' }).selectOption('dark')
    await page.setViewportSize({ width: 1280, height: 720 })
    await page.screenshot({ path: 'test-results/attendance-adhoc-dark.png' })
    await page.getByRole('link', { name: 'นักเรียน', exact: true }).click()
    await page
      .getByRole('row')
      .filter({ has: page.getByRole('cell', { name: 'AT001', exact: true }) })
      .getByRole('button', { name: 'ดูข้อมูล', exact: true })
      .click()
    await expect(page.getByRole('tab', { name: 'การเงิน', exact: true })).toHaveCount(0)
    await page.getByRole('tab', { name: 'การเข้าเรียน', exact: true }).click()
    await expect(page.getByRole('cell', { name: 'มาเรียน', exact: true })).toHaveCount(1)
    await expect(page.getByRole('cell', { name: 'ลา', exact: true })).toHaveCount(1)
    await expect(page.getByRole('cell', { name: /AT002/ })).toHaveCount(0)
    await page.screenshot({ path: 'test-results/student-attendance-history.png' })
    await page.getByRole('tab', { name: 'ผลการเรียน', exact: true }).click()
    await expect(page.getByRole('cell', { name: 'A / 4.00', exact: true })).toBeVisible()
    await expect(page.getByRole('cell', { name: 'F / 0.00', exact: true })).toBeVisible()
    await expect(page.getByRole('cell', { name: /AT002/ })).toHaveCount(0)
    await page.screenshot({ path: 'test-results/student-grades-history.png' })
    await page.getByRole('checkbox', { name: 'เฉพาะฉบับปัจจุบัน', exact: true }).check()
    await page.getByRole('button', { name: 'ค้นหา', exact: true }).click()
    await expect(page.getByRole('cell', { name: 'A / 4.00', exact: true })).toHaveCount(0)
    await expect(page.getByRole('cell', { name: 'F / 0.00', exact: true })).toBeVisible()
    expect(errors).toEqual([])
  } finally {
    await app.close()
    rmSync(folder, { recursive: true, force: true })
  }
})
