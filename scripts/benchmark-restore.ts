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
  readFileSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir, cpus } from 'node:os'
import { join, resolve } from 'node:path'
import { setupInput } from '../tests/fixtures'
import { parseArgs } from 'node:util'
import assert from 'node:assert/strict'

// Opt-in, synthetic, warm-cache benchmark of the actual Electron restore:open IPC path.
// All modes use only an owned temporary school. Dialog/shell/relaunch actions are supervised.
// --commit performs a real commit and normal startup recovery ONLY in that temporary school.
const { values } = parseArgs({
  options: { backups: { type: 'boolean' }, commit: { type: 'boolean' } },
})
assert(!(values.backups && values.commit), 'Choose --backups or --commit, not both')
const backupsMode = values.backups ?? false,
  commitMode = values.commit ?? false
const MiB = 1024 * 1024
const sizes = [0, 64, 256]
const repeats = 3
const root = mkdtempSync(join(tmpdir(), 'school-restore-benchmark-'))
type Heartbeat = {
  last: number
  started: number
  ticks: number
  maxGapMs: number
  timer?: NodeJS.Timeout
  gaps: { startMs: number; durationMs: number }[]
}
async function digest(file: string) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}
async function startHeartbeat(app: ElectronApplication) {
  await app.evaluate(() => {
    const now = performance.now()
    const sample: Heartbeat = {
      started: now,
      last: now,
      ticks: 0,
      maxGapMs: 0,
      gaps: [],
    }
    sample.timer = setInterval(() => {
      const now = performance.now()
      if (now - sample.last > 50 && sample.gaps.length < 100)
        sample.gaps.push({ startMs: sample.last - sample.started, durationMs: now - sample.last })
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
      gaps: sample.gaps,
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
        if (backupsMode || commitMode)
          db.exec("UPDATE app_setting SET value='false' WHERE key='backup.enabled'")
        db.exec('COMMIT')
      } finally {
        db.close()
      }
      const before = await digest(source)
      const samples = []
      const safetyId = randomUUID(),
        safetyFolder = join(root, '.restore', safetyId)
      if (backupsMode || commitMode) {
        await app.close()
        const primary = join(root, 'school.db')
        if (['-wal', '-shm', '-journal'].some((suffix) => existsSync(primary + suffix)))
          throw Error('FIXTURE_REQUIRES_CLOSED_DATABASE')
        // Only this benchmark's stopped, temporary school is replaced; never copy a live primary.
        copyFileSync(source, primary)
        if (backupsMode) {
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
        }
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
        if (commitMode) {
          const marker = `benchmark-current-${payloadMiB}-${run}`
          const changed = await page.evaluate(async (nameTh) => {
            const school = await window.school.school.get()
            if (!school.success) return school
            const { code, nameEn, address, phone, email, updatedAt } = school.data
            return window.school.school.update({
              code,
              nameTh,
              nameEn: nameEn ?? '',
              address: address ?? '',
              phone: phone ?? '',
              email: email ?? '',
              expectedUpdatedAt: updatedAt,
            })
          }, marker)
          assert(changed.success, 'Current marker update failed')
          await app.evaluate(({ app, dialog }) => {
            const state = globalThis as unknown as {
              benchmarkQuit: () => void
              benchmarkQuitRequested: boolean
            }
            state.benchmarkQuit = app.quit.bind(app)
            state.benchmarkQuitRequested = false
            app.quit = () => {
              state.benchmarkQuitRequested = true
            }
            app.relaunch = () => {} // This supervisor launches the replacement process.
            dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false })
            // A failed synthetic commit must return its IPC error, not block on an OS modal.
            dialog.showErrorBox = () => {}
          })
          // tsx decorates named functions; its helper is not part of a serialized closure.
          await app.evaluate('globalThis.__name = (target) => target')
          await app.evaluate(({ app }) => {
            const require = process
              .getBuiltinModule('module')
              .createRequire(`${app.getAppPath()}/package.json`)
            const exports = Object.values(require.cache)
              .map((module) => module?.exports as Record<string, unknown> | undefined)
              .find(
                (value) =>
                  typeof value?.verifySnapshot === 'function' &&
                  typeof value?.finalizeSnapshot === 'function',
              )
            if (!exports) throw Error('BENCHMARK_PROFILE_EXPORTS_MISSING')
            const profile = {
              active: true,
              depth: 0,
              events: [] as { name: string; durationMs: number; depth: number }[],
            }
            ;(globalThis as unknown as { commitProfile: typeof profile }).commitProfile = profile
            const wrap = (object: Record<string, unknown>, key: string, name: string) => {
              const original = object[key] as (...args: unknown[]) => unknown
              object[key] = function (this: unknown, ...args: unknown[]) {
                if (!profile.active) return Reflect.apply(original, this, args)
                const started = performance.now(),
                  depth = profile.depth++
                try {
                  return Reflect.apply(original, this, args)
                } finally {
                  profile.depth--
                  if (profile.events.length < 1000)
                    profile.events.push({ name, durationMs: performance.now() - started, depth })
                }
              }
            }
            wrap(
              process.getBuiltinModule('crypto') as unknown as Record<string, unknown>,
              'scrypt',
              'scrypt-dispatch',
            )
            wrap(exports, 'verifySnapshot', 'verify')
            wrap(exports, 'finalizeSnapshot', 'finalize')
            wrap(exports, 'openDatabase', 'open-migrate')
            wrap(require('better-sqlite3').prototype, 'close', 'sqlite-close')
            wrap(
              process.getBuiltinModule('fs') as unknown as Record<string, unknown>,
              'fsyncSync',
              'fsync',
            )
          })
          await startHeartbeat(app)
          const committed = await page.evaluate((input) => window.school.restores.commit(input), {
            token: preview.data.token,
            password: setupInput.admin.password,
            confirmed: true as const,
          })
          const commitSample = {
            operation: 'commit',
            ...(await stopHeartbeat(app)),
            phases: await app.evaluate(() => {
              const profile = (
                globalThis as unknown as {
                  commitProfile: {
                    active: boolean
                    events: { name: string; durationMs: number; depth: number }[]
                  }
                }
              ).commitProfile
              profile.active = false
              return profile.events
            }),
          }
          assert(
            committed.success && committed.data?.restartRequired,
            'Commit did not request restart',
          )
          await expect
            .poll(() =>
              app.evaluate(
                () =>
                  (globalThis as unknown as { benchmarkQuitRequested: boolean })
                    .benchmarkQuitRequested,
              ),
            )
            .toBe(true)
          const journalPath = join(root, 'restore-journal.json')
          const journal = JSON.parse(readFileSync(journalPath, 'utf8'))
          assert.equal(journal.phase, 'prepared')
          assert.equal(journal.id, preview.data.token)
          assert.equal(journal.schoolId, login.data.schoolId)
          const stagedFolder = join(root, '.restore', preview.data.token)
          assert.equal(await digest(join(root, 'school.db')), journal.original)
          assert.equal(await digest(join(stagedFolder, 'candidate.db')), journal.candidate)
          assert.equal(await digest(join(stagedFolder, 'safety.db')), journal.safety)
          const inspect = (file: string, expectedName: string) => {
            const db = new DatabaseSync(file, { readOnly: true })
            try {
              assert.equal(db.prepare('PRAGMA integrity_check').get()?.integrity_check, 'ok')
              assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0)
              assert.equal(db.prepare('SELECT name_th FROM school').get()?.name_th, expectedName)
              assert.equal(
                db
                  .prepare("SELECT count(*) AS n FROM audit_log WHERE action='benchmark.synthetic'")
                  .get()?.n,
                rows,
              )
            } finally {
              db.close()
            }
          }
          inspect(join(stagedFolder, 'safety.db'), marker)
          inspect(join(stagedFolder, 'candidate.db'), setupInput.school.nameTh)
          await app.evaluate(({ app }) => {
            app.quit = (globalThis as unknown as { benchmarkQuit: () => void }).benchmarkQuit
          })
          await app.close()
          const started = performance.now()
          app = await electron.launch({ args: ['.'], env })
          page = await app.firstWindow()
          await expect(
            page.getByRole('heading', { name: 'เข้าสู่ระบบ', exact: true }),
          ).toBeVisible()
          const startupSample = {
            operation: 'startup-to-login',
            durationMs: performance.now() - started,
          }
          const session = await page.evaluate(
            (input) => window.school.auth.login(input),
            setupInput.admin,
          )
          assert(
            session.success && session.data.schoolId === login.data.schoolId,
            'Restored credentials failed',
          )
          assert.equal(JSON.parse(readFileSync(journalPath, 'utf8')).phase, 'complete')
          inspect(join(root, 'school.db'), setupInput.school.nameTh)
          assert.equal(await digest(join(stagedFolder, 'previous.db')), journal.original)
          assert.equal(await digest(join(stagedFolder, 'safety.db')), journal.safety)
          inspect(join(stagedFolder, 'previous.db'), marker)
          assert.equal(await digest(source), before, 'Source changed')
          samples.push(commitSample, startupSample)
          for (const measurement of [commitSample, startupSample])
            console.log(
              JSON.stringify({
                payloadMiB,
                fileMiB: statSync(source).size / MiB,
                run: run + 1,
                ...measurement,
              }),
            )
          // Test-only teardown of a completed cycle; never a production cleanup procedure.
          rmSync(journalPath)
          rmSync(stagedFolder, { recursive: true })
          continue
        }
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
      `${commitMode ? 'commit' : backupsMode ? 'backups' : 'restore'}-${Date.now()}-${randomUUID()}.json`,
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
          limitations: commitMode
            ? 'Actual commit and normal startup recovery in an owned synthetic temporary school only. Dialog accepted by stub; quit briefly held for measurement, then real shutdown and supervised replacement launch. Startup is launch-to-login wall time, NOT a Main heartbeat/recovery-only metric. No cold disk, crash/power-loss, native installed-Windows or disaster-recovery acceptance claim.'
            : backupsMode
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
    // Restore a held quit even when a commit assertion fails, so the owned process can stop.
    if (commitMode)
      await app
        .evaluate(({ app }) => {
          const quit = (globalThis as unknown as { benchmarkQuit?: () => void }).benchmarkQuit
          if (quit) app.quit = quit
        })
        .catch(() => {})
    await app.close()
  }
}
main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => rmSync(root, { recursive: true, force: true }))
