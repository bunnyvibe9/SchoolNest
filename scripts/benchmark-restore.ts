import { _electron as electron, expect, type ElectronApplication } from '@playwright/test'
import { DatabaseSync } from 'node:sqlite'
import { createHash, randomUUID } from 'node:crypto'
import {
  createReadStream,
  existsSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  statSync,
  statfsSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir, cpus } from 'node:os'
import { join, resolve } from 'node:path'
import { setupInput } from '../tests/fixtures'

// Opt-in, synthetic, warm-cache benchmark of the actual Electron restore:open IPC path.
// Dialog/shell actions are stubbed; no restore commit or production database is used.
// --backups instead measures manual creation and retained-safety reveal using closed-fixture relaunches.
const backupsMode = process.argv.includes('--backups')
const MiB = 1024 * 1024
const sizes = [0, 64, 256]
const repeats = 3
const root = mkdtempSync(join(tmpdir(), 'school-restore-benchmark-'))
type Heartbeat = {
  last: number
  started: number
  ticks: number
  maxGapMs: number
  timer: NodeJS.Timeout
}
async function digest(file: string) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}
async function startHeartbeat(app: ElectronApplication) {
  await app.evaluate(() => {
    const now = performance.now()
    const sample = { started: now, last: now, ticks: 0, maxGapMs: 0 } as Heartbeat
    sample.timer = setInterval(() => {
      const now = performance.now()
      sample.maxGapMs = Math.max(sample.maxGapMs, now - sample.last)
      sample.last = now
      sample.ticks++
    }, 10)
    ;(globalThis as unknown as { restoreBenchmark: Heartbeat }).restoreBenchmark = sample
  })
}
async function stopHeartbeat(app: ElectronApplication) {
  return app.evaluate(() => {
    const sample = (globalThis as unknown as { restoreBenchmark: Heartbeat }).restoreBenchmark
    clearInterval(sample.timer)
    const now = performance.now()
    return {
      durationMs: now - sample.started,
      maxGapMs: Math.max(sample.maxGapMs, now - sample.last),
      ticks: sample.ticks,
      rssAfterMiB: process.memoryUsage().rss / 1024 / 1024,
    }
  })
}
async function main() {
  const space = statfsSync(root, { bigint: true })
  if (space.bavail * space.bsize < 4n * 1024n ** 3n)
    throw Error('Benchmark requires 4 GiB of free temporary disk space')
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined && entry[0] !== 'ELECTRON_RENDERER_URL',
    ),
  )
  env.SCHOOL_TEST_USER_DATA = root
  let app = await electron.launch({ args: ['.'], env })
  try {
    let page = await app.firstWindow()
    await expect(page.getByRole('heading', { name: 'ยินดีต้อนรับ' })).toBeVisible()
    const setup = await page.evaluate((input) => window.school.setup.complete(input), setupInput)
    if (!setup.success) throw Error(`SETUP_${setup.error.code}`)
    await page.reload()
    await expect(page.getByRole('heading', { name: 'เข้าสู่ระบบ', exact: true })).toBeVisible()
    const login = await page.evaluate((input) => window.school.auth.login(input), setupInput.admin)
    if (!login.success) throw Error(`LOGIN_${login.error.code}`)
    const backup = await page.evaluate(() => window.school.backups.create())
    if (!backup.success) throw Error(`BACKUP_${backup.error.code}`)
    const base = join(root, 'backups', backup.data.fileName)
    const environment = await app.evaluate(() => ({
      platform: process.platform,
      arch: process.arch,
      versions: process.versions,
    }))
    await startHeartbeat(app)
    await new Promise((resolve) => setTimeout(resolve, 250))
    const idle = await stopHeartbeat(app)
    const results = []
    for (const payloadMiB of sizes) {
      const source = join(root, `synthetic-${payloadMiB}.db`)
      copyFileSync(base, source)
      const db = new DatabaseSync(source)
      const payload = JSON.stringify({ synthetic: true, note: 'x'.repeat(4096) })
      const rows = Math.ceil((payloadMiB * MiB) / Buffer.byteLength(payload))
      try {
        db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=DELETE; BEGIN IMMEDIATE')
        const insert = db.prepare(
          'INSERT INTO audit_log (id,school_id,user_id,action,entity_type,entity_id,new_data,created_at) VALUES (?,?,?,?,?,?,?,?)',
        )
        for (let i = 0; i < rows; i++)
          insert.run(
            randomUUID(),
            login.data.schoolId,
            login.data.id,
            'benchmark.synthetic',
            'school',
            login.data.schoolId,
            payload,
            '2026-06-01T00:00:00.000Z',
          )
        if (backupsMode) db.exec("UPDATE app_setting SET value='false' WHERE key='backup.enabled'")
        db.exec('COMMIT')
      } finally {
        db.close()
      }
      const before = await digest(source)
      const samples = []
      const safetyId = randomUUID(),
        safetyFolder = join(root, '.restore', safetyId)
      if (backupsMode) {
        await app.close()
        const primary = join(root, 'school.db')
        if (['-wal', '-shm', '-journal'].some((suffix) => existsSync(primary + suffix)))
          throw Error('FIXTURE_REQUIRES_CLOSED_DATABASE')
        // Only this benchmark's stopped, temporary school is replaced; never copy a live primary.
        copyFileSync(source, primary)
        mkdirSync(safetyFolder, { recursive: true, mode: 0o700 })
        copyFileSync(source, join(safetyFolder, 'safety.db'))
        // Synthetic terminal metadata only, not a commit/recovery/durability test.
        writeFileSync(
          join(root, 'restore-journal.json'),
          JSON.stringify({
            version: 1,
            phase: 'complete',
            id: safetyId,
            schoolId: login.data.schoolId,
            original: await digest(base),
            candidate: before,
            safety: before,
          }),
          { mode: 0o600 },
        )
        app = await electron.launch({ args: ['.'], env })
        page = await app.firstWindow()
        await expect(page.getByRole('heading', { name: 'เข้าสู่ระบบ', exact: true })).toBeVisible()
        const session = await page.evaluate(
          (input) => window.school.auth.login(input),
          setupInput.admin,
        )
        if (!session.success || session.data.schoolId !== login.data.schoolId)
          throw Error('FIXTURE_LOGIN_FAILED')
        await app.evaluate(({ shell }) => {
          shell.showItemInFolder = () => {}
        })
      }
      for (let run = 0; run < repeats; run++) {
        if (backupsMode) {
          await startHeartbeat(app)
          const created = await page.evaluate(() => window.school.backups.create())
          const manual = { operation: 'manual-create', ...(await stopHeartbeat(app)) }
          if (!created.success) throw Error(`BACKUP_${created.error.code}`)
          const published = join(root, 'backups', created.data.fileName)
          const snapshot = new DatabaseSync(published, { readOnly: true })
          try {
            if (
              snapshot.prepare('PRAGMA journal_mode').get()?.journal_mode !== 'delete' ||
              snapshot.prepare('PRAGMA integrity_check').get()?.integrity_check !== 'ok' ||
              snapshot.prepare('PRAGMA foreign_key_check').all().length
            )
              throw Error('PUBLISHED_SNAPSHOT_INVALID')
            if (
              snapshot
                .prepare(
                  "SELECT count(*) AS count FROM audit_log WHERE action='benchmark.synthetic'",
                )
                .get()?.count !== rows
            )
              throw Error('PUBLISHED_ROWS_MISSING')
          } finally {
            snapshot.close()
          }
          samples.push(manual)
          console.log(
            JSON.stringify({
              payloadMiB,
              fileMiB: created.data.bytes / MiB,
              run: run + 1,
              ...manual,
            }),
          )
          rmSync(published)
          await startHeartbeat(app)
          const revealed = await page.evaluate(() => window.school.restores.revealSafety())
          const safety = { operation: 'safety-reveal', ...(await stopHeartbeat(app)) }
          if (!revealed.success) throw Error(`SAFETY_${revealed.error.code}`)
          if (
            (await digest(source)) !== before ||
            (await digest(join(safetyFolder, 'safety.db'))) !== before
          )
            throw Error('SOURCE_CHANGED')
          samples.push(safety)
          console.log(
            JSON.stringify({
              payloadMiB,
              fileMiB: statSync(source).size / MiB,
              run: run + 1,
              ...safety,
            }),
          )
          continue
        }
        await app.evaluate(({ dialog }, file) => {
          dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
        }, source)
        await startHeartbeat(app)
        const preview = await page.evaluate(() => window.school.restores.open())
        const sample = await stopHeartbeat(app)
        if (!preview.success) throw Error(`RESTORE_${preview.error.code}`)
        if (!preview.data) throw Error('RESTORE_PREVIEW_CANCELLED')
        if (preview.data.sourceMigrations !== preview.data.migrations)
          throw Error('UNEXPECTED_MIGRATION')
        const discard = await page.evaluate(
          (token) => window.school.restores.discard(token),
          preview.data.token,
        )
        if (!discard.success) throw Error('DISCARD_FAILED')
        if ((await digest(source)) !== before) throw Error('SOURCE_CHANGED')
        samples.push(sample)
        console.log(
          JSON.stringify({
            payloadMiB,
            fileMiB: statSync(source).size / MiB,
            run: run + 1,
            ...sample,
          }),
        )
      }
      results.push({ payloadMiB, rows, fileMiB: statSync(source).size / MiB, samples })
      rmSync(source)
      if (backupsMode) {
        rmSync(join(root, 'restore-journal.json'))
        rmSync(safetyFolder, { recursive: true })
      }
    }
    const folder = resolve('.local/benchmarks')
    mkdirSync(folder, { recursive: true })
    const output = join(
      folder,
      `${backupsMode ? 'backups' : 'restore'}-${Date.now()}-${randomUUID()}.json`,
    )
    writeFileSync(
      output,
      JSON.stringify(
        {
          capturedAt: new Date().toISOString(),
          environment,
          cpu: cpus()[0]?.model,
          intervalMs: 10,
          diagnosticBudgetMs: 100,
          idle,
          results,
          limitations: backupsMode
            ? 'Actual manual-create and safety-reveal IPC, synthetic audit-heavy warm-cache data. Auto backups disabled in the closed fixture; safety uses synthetic terminal metadata and shell action is stubbed. No commit, startup recovery, daily verification, cold disk or Windows durability claim.'
            : 'Synthetic audit-heavy warm-cache snapshots; native picker stubbed. Measures Main timer gaps, not peak memory, cold disks, commit/recovery or installed-Windows durability. No restore was committed.',
        },
        null,
        2,
      ),
      { mode: 0o600 },
    )
    console.log(`Report: ${output}`)
  } finally {
    await app.close()
  }
}
main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => rmSync(root, { recursive: true, force: true }))
