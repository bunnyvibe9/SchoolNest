import { test, expect, _electron as electron } from '@playwright/test'
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { setupInput } from '../fixtures'
import { interruptedRestoreFixture } from './restore-recovery-fixture'
const hash = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex')
test('prepares a fresh profile through the real offline CLI and activates it without altering damaged evidence', async () => {
  const root = mkdtempSync(join(tmpdir(), 'school-disaster-ui-')),
    old = join(root, 'profile'),
    fresh = join(root, 'prepared'),
    archive = join(root, 'archive')
  mkdirSync(old)
  const launch = (folder: string) =>
    electron.launch({ args: ['.'], env: { ...process.env, SCHOOL_TEST_USER_DATA: folder } })
  let app = await launch(old)
  let cli: ReturnType<typeof spawn> | undefined, cliClosed: Promise<unknown> | undefined
  try {
    let page = await app.firstWindow()
    await expect(page.getByRole('heading', { name: 'ยินดีต้อนรับ' })).toBeVisible()
    expect(
      await page.evaluate((input) => window.school.setup.complete(input), setupInput),
    ).toMatchObject({ success: true })
    await page.reload()
    await expect(page.getByRole('heading', { name: 'เข้าสู่ระบบ', exact: true })).toBeVisible()
    expect(
      await page.evaluate((input) => window.school.auth.login(input), setupInput.admin),
    ).toMatchObject({ success: true })
    const school = await page.evaluate(() => window.school.school.get())
    if (!school.success) throw Error('School fixture unavailable')
    expect(await page.evaluate(() => window.school.backups.create())).toMatchObject({
      success: true,
    })
    await app.close()
    const source = join(
      old,
      'backups',
      readdirSync(join(old, 'backups')).find((name) => name.startsWith('manual-'))!,
    )
    const sha256 = hash(source)
    // Owned synthetic failure only; production profiles are never launched or edited.
    const names = ['school.db', 'school.db-wal', 'school.db-shm', 'restore-journal.json']
    for (const name of names) writeFileSync(join(old, name), `unreadable synthetic ${name}`)
    const evidence = names.map((name) => hash(join(old, name)))
    const require = createRequire(import.meta.url),
      executable = require('electron') as string
    // Electron-as-Node keeps the already-built native ABI; the normal operator wrapper uses Node22.
    const result = await new Promise<{ code: number | null; output: string }>((resolve, reject) => {
      const child = spawn(
        executable,
        [
          '--import',
          'tsx',
          'scripts/recover-offline.ts',
          '--source',
          source,
          '--destination',
          fresh,
          '--school-id',
          school.data.id,
          '--sha256',
          sha256,
          '--credentials-stdin',
        ],
        { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: 'pipe' },
      )
      cli = child
      cliClosed = new Promise((resolve) => child.once('close', resolve))
      child.stdin.on('error', reject)
      let output = ''
      child.stdout.on('data', (data) => {
        output += data.toString()
      })
      child.stderr.on('data', (data) => {
        output += data.toString()
      })
      child.once('error', reject)
      child.once('close', (code) => resolve({ code, output }))
      child.stdin.end(JSON.stringify(setupInput.admin))
    })
    expect(result.code).toBe(0)
    expect(result.output.includes(setupInput.admin.password)).toBe(false)
    const report = JSON.parse(readFileSync(join(fresh, 'disaster-recovery.json'), 'utf8'))
    expect(report).toMatchObject({ state: 'ready', schoolId: school.data.id, sourceSha256: sha256 })
    expect(hash(join(fresh, 'school.db'))).toBe(report.installedSha256)
    expect(hash(source)).toBe(sha256)
    expect(names.map((name) => hash(join(old, name)))).toEqual(evidence)
    app = await launch(fresh)
    page = await app.firstWindow()
    await expect(page.getByRole('heading', { name: 'เข้าสู่ระบบ', exact: true })).toBeVisible()
    expect(
      await page.evaluate((input) => window.school.auth.login(input), setupInput.admin),
    ).toMatchObject({ success: true })
    expect(await page.evaluate(() => window.school.system.status())).toMatchObject({
      success: true,
      data: { schoolName: setupInput.school.nameTh },
    })
    expect(await page.evaluate(() => window.school.backups.create())).toMatchObject({
      success: true,
    })
    await app.close()
    // The offline provenance marker must not block a later, authorized restore's missing-primary replay.
    interruptedRestoreFixture(fresh)
    // Supervised runbook activation only after both apps stop: archive whole old profile, never merge.
    renameSync(old, archive)
    renameSync(fresh, old)
    app = await launch(old)
    page = await app.firstWindow()
    await expect(page.getByRole('heading', { name: 'เข้าสู่ระบบ', exact: true })).toBeVisible()
    expect(
      await page.evaluate((input) => window.school.auth.login(input), setupInput.admin),
    ).toMatchObject({ success: true })
    expect(names.map((name) => hash(join(archive, name)))).toEqual(evidence)
    expect(hash(join(archive, 'backups', basename(source)))).toBe(sha256)
  } finally {
    cli?.kill()
    await cliClosed
    await app.close().catch(() => {})
    rmSync(root, { recursive: true, force: true })
  }
})
test('refuses an incomplete recovery before creating a primary database', async () => {
  const root = mkdtempSync(join(tmpdir(), 'school-incomplete-recovery-'))
  const marker = join(root, 'refused'),
    hook = join(root, 'dialog-hook.cjs')
  writeFileSync(join(root, 'disaster-recovery.json'), '{"state":"incomplete"}')
  writeFileSync(
    hook,
    `require('electron').dialog.showErrorBox = () => require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'refused')`,
  )
  const executable = createRequire(import.meta.url)('electron') as string
  const child = spawn(executable, ['-r', hook, '.'], {
    env: { ...process.env, SCHOOL_TEST_USER_DATA: root },
    stdio: 'ignore',
  })
  const closed = new Promise((resolve) => child.once('close', resolve))
  try {
    await closed
    expect(readFileSync(marker, 'utf8')).toBe('refused')
    expect(readdirSync(root)).not.toContain('school.db')
  } finally {
    child.kill()
    await closed
    rmSync(root, { recursive: true, force: true })
  }
})
