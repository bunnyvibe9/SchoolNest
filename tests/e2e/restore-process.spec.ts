import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setupInput } from '../fixtures'

test('reaps a killed restore helper, rejects invalid input and can prepare again without replacing data', async () => {
  const root = mkdtempSync(join(tmpdir(), 'school-restore-process-ui-'))
  const app = await electron.launch({
    args: ['.'],
    env: { ...process.env, SCHOOL_TEST_USER_DATA: root },
  })
  try {
    // Optional ASAR smoke: load the packaged helper, never launch the packaged app's real profile.
    const packagedWorker = process.env.SCHOOL_TEST_RESTORE_WORKER
    if (packagedWorker)
      await app.evaluate(({ utilityProcess }, entry) => {
        const fork = utilityProcess.fork
        utilityProcess.fork = (_entry, args, options) => fork(entry, args, options)
      }, packagedWorker)
    const page = await app.firstWindow()
    await expect(page.getByRole('heading', { name: 'ยินดีต้อนรับ' })).toBeVisible()
    expect(
      await page.evaluate((input) => window.school.setup.complete(input), setupInput),
    ).toMatchObject({ success: true })
    await page.reload()
    await expect(page.getByRole('heading', { name: 'เข้าสู่ระบบ', exact: true })).toBeVisible()
    expect(
      await page.evaluate((input) => window.school.auth.login(input), setupInput.admin),
    ).toMatchObject({ success: true })
    await app.evaluate(
      ({ utilityProcess, dialog }, source) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [source] })
        const original = utilityProcess.fork
        utilityProcess.fork = (...args) => {
          utilityProcess.fork = original
          const child = original(...args)
          child.once('spawn', () => child.kill())
          return child
        }
      },
      join(root, 'school.db'),
    )
    expect(await page.evaluate(() => window.school.restores.open())).toMatchObject({
      success: false,
      error: { code: 'INTERNAL_ERROR' },
    })
    expect(readdirSync(join(root, '.restore'))).toEqual([])
    const invalid = join(root, 'invalid.db')
    writeFileSync(invalid, 'synthetic non-SQLite input')
    await app.evaluate(({ dialog }, source) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [source] })
    }, invalid)
    expect(await page.evaluate(() => window.school.restores.open())).toMatchObject({
      success: false,
      error: { code: 'VALIDATION_ERROR' },
    })
    expect(readdirSync(join(root, '.restore'))).toEqual([])
    await app.evaluate(
      ({ dialog }, source) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [source] })
      },
      join(root, 'school.db'),
    )
    // Hold delivery to a real child so logout occurs during preparation, not after it.
    await app.evaluate(({ utilityProcess }) => {
      const original = utilityProcess.fork
      utilityProcess.fork = (...args) => {
        utilityProcess.fork = original
        const child = original(...args)
        const post = child.postMessage.bind(child)
        child.postMessage = (message, transfer) => {
          if (message === 'finish') post(message, transfer)
          else
            (globalThis as unknown as { releaseRestore?: () => void }).releaseRestore = () =>
              post(message, transfer)
        }
        return child
      }
    })
    const preparing = page.evaluate(() => window.school.restores.open())
    await expect
      .poll(() =>
        app.evaluate(
          () => typeof (globalThis as unknown as { releaseRestore?: () => void }).releaseRestore,
        ),
      )
      .toBe('function')
    expect(await page.evaluate(() => window.school.auth.logout())).toMatchObject({ success: true })
    await app.evaluate(() => {
      const state = globalThis as unknown as { releaseRestore?: () => void }
      state.releaseRestore!()
      delete state.releaseRestore
    })
    expect(await preparing).toMatchObject({ success: false, error: { code: 'UNAUTHENTICATED' } })
    expect(readdirSync(join(root, '.restore'))).toEqual([])
    expect(
      await page.evaluate((input) => window.school.auth.login(input), setupInput.admin),
    ).toMatchObject({ success: true })
    const preview = await page.evaluate(() => window.school.restores.open())
    if (!preview.success || !preview.data) throw Error('Expected preview after helper failures')
    expect(
      await page.evaluate((token) => window.school.restores.discard(token), preview.data.token),
    ).toMatchObject({ success: true })
    expect(readdirSync(join(root, '.restore'))).toEqual([])
    const before = await page.evaluate(() => window.school.backups.status())
    if (!before.success) throw Error('Expected backup status')
    await app.evaluate(({ utilityProcess }) => {
      const original = utilityProcess.fork
      utilityProcess.fork = (...args) => {
        utilityProcess.fork = original
        const child = original(...args)
        child.once('spawn', () => child.kill())
        return child
      }
    })
    expect(await page.evaluate(() => window.school.backups.create())).toMatchObject({
      success: false,
      error: { code: 'INTERNAL_ERROR' },
    })
    const failed = await page.evaluate(() => window.school.backups.status())
    expect(failed).toMatchObject({ success: true, data: { busy: false, total: before.data.total } })
    expect(
      readdirSync(join(root, 'backups')).some((name) => name.startsWith('.backup-pending-')),
    ).toBe(false)
    expect(await page.evaluate(() => window.school.backups.create())).toMatchObject({
      success: true,
    })
    expect(
      (await app.evaluate(({ app }) => app.getAppMetrics())).filter((metric) =>
        ['School restore preparation', 'School snapshot validation'].includes(metric.name ?? ''),
      ),
    ).toEqual([])
    expect(await page.evaluate(() => window.school.auth.current())).toMatchObject({
      success: true,
      data: { username: setupInput.admin.username },
    })
  } finally {
    await app.close()
    rmSync(root, { recursive: true, force: true })
  }
})
