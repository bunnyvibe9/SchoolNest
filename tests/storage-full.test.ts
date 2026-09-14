// Explicit macOS-only bounded-volume check; never fill the host volume.
import { expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  rmSync,
  statfsSync,
  statSync,
  writeSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { openDatabase } from '../src/main/database/database'
import { SetupService } from '../src/main/services/setup.service'
import { AuthService } from '../src/main/services/auth.service'
import { AuthRepository } from '../src/main/repositories/auth.repository'
import { AuditRepository } from '../src/main/repositories/audit.repository'
import { SchoolService } from '../src/main/services/school.service'
import { createSnapshot, verifySnapshot } from '../src/main/database/backup'
import { stageRestore, restoreFolder, fileDigest } from '../src/main/database/restore-stage'
import { recordRestoreIntent, recoverOfflineRestore } from '../src/main/database/restore-journal'
import { setupInput } from './fixtures'
const enabled = process.platform === 'darwin' && process.env.SCHOOL_STORAGE_FAULTS === '1'
function fillVolume(filler: string) {
  const fd = openSync(filler, 'wx')
  let written = 0
  try {
    // Bound host consumption even if the mount capacity assertion were ever to regress.
    for (const size of [1024 * 1024, 4096, 1]) {
      const bytes = Buffer.alloc(size, 1)
      while (true) {
        try {
          const count = writeSync(fd, bytes)
          written += count
          if (count === 0 || written > 64 * 1024 * 1024) throw Error('FILL_BOUND_EXCEEDED')
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOSPC') throw error
          break
        }
      }
    }
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
}
it.runIf(enabled).each(['publication', 'live', 'checkpoint'] as const)(
  '%s on a full 64 MiB image preserves data and resumes after space is freed',
  async (mode) => {
    const space = statfsSync(tmpdir(), { bigint: true })
    expect(space.bavail * space.bsize >= 256n * 1024n * 1024n).toBe(true)
    const root = mkdtempSync(join(tmpdir(), 'school-bounded-disk-')),
      image = join(root, 'disk.dmg'),
      mount = join(root, 'mount')
    const disk = (...args: string[]) => {
      const result = spawnSync('hdiutil', args, { encoding: 'utf8', timeout: 20_000 })
      if (result.status !== 0)
        throw Error(`OWNED_IMAGE_COMMAND_FAILED:${args[0]}:${result.stderr.trim()}`)
    }
    let mounted = false,
      passed = false
    let source: ReturnType<typeof openDatabase> | undefined
    try {
      disk(
        'create',
        '-size',
        '64m',
        '-fs',
        'APFS',
        '-volname',
        'SchoolFault',
        '-type',
        'UDIF',
        '-nospotlight',
        image,
      )
      mkdirSync(mount)
      disk('attach', '-nobrowse', '-mountpoint', mount, image)
      mounted = true
      const volume = statfsSync(mount, { bigint: true })
      expect(volume.blocks * volume.bsize <= 128n * 1024n * 1024n).toBe(true)
      const migrations = resolve('src/main/database/migrations'),
        primary = join(mount, 'school.db')
      source = openDatabase(primary, migrations)
      await new SetupService(source.db).complete(setupInput)
      const schoolId = (source.sqlite.prepare('SELECT id FROM school').get() as { id: string }).id
      if (mode !== 'publication') {
        const auth = new AuthService(new AuthRepository(source.db))
        await auth.login(1, setupInput.admin)
        const schools = new SchoolService(source.db, auth),
          before = schools.get(1)
        const audits = () => source!.sqlite.prepare('SELECT * FROM audit_log ORDER BY id').all()
        const beforeAudits = audits()
        const changes = () =>
          (source!.sqlite.prepare('SELECT total_changes() AS n').get() as { n: number }).n
        source.sqlite.pragma('wal_checkpoint(TRUNCATE)')
        expect(source.sqlite.pragma('journal_mode', { simple: true })).toBe('wal')
        const filler = join(mount, 'filler')
        if (mode === 'checkpoint') {
          source.sqlite.pragma('wal_autocheckpoint = 0') // Test-only: retain committed WAL for the fault.
          const saved = schools.update(1, {
            ...setupInput.school,
            nameTh: 'committed in WAL',
            expectedUpdatedAt: before.updatedAt,
          })
          const payload = { padding: 'x'.repeat(4 * 1024 * 1024) }
          new AuditRepository(source.db).append(
            auth.requireUser(1).id,
            'test.storage.payload',
            'school',
            schoolId,
            null,
            payload,
          )
          expect(statSync(primary + '-wal').size).toBeGreaterThan(4 * 1024 * 1024)
          expect(statSync(primary).size).toBeLessThan(statSync(primary + '-wal').size)
          fillVolume(filler)
          expect(() => source!.sqlite.pragma('wal_checkpoint(TRUNCATE)')).toThrow(
            expect.objectContaining({ code: 'SQLITE_FULL' }),
          )
          expect(schools.get(1)).toEqual(saved)
          expect(audits()).toHaveLength(beforeAudits.length + 2)
          expect(source.sqlite.pragma('integrity_check', { simple: true })).toBe('ok')
          auth.clear()
          source.close()
          source = undefined
          // Closing while still full must retain the committed WAL, not silently discard it.
          expect(statSync(primary + '-wal').size).toBeGreaterThan(4 * 1024 * 1024)
          rmSync(filler)
          source = openDatabase(primary, migrations)
          expect(source.sqlite.pragma('wal_checkpoint(TRUNCATE)')).toEqual([
            { busy: 0, log: 0, checkpointed: 0 },
          ])
          source.close()
          source = openDatabase(primary, migrations)
          expect(source.sqlite.prepare('SELECT name_th FROM school').get()).toEqual({
            name_th: saved.nameTh,
          })
          expect(
            source.sqlite
              .prepare("SELECT new_data FROM audit_log WHERE action='test.storage.payload'")
              .get(),
          ).toEqual({ new_data: JSON.stringify(payload) })
          expect(audits()).toHaveLength(beforeAudits.length + 2)
          expect(source.sqlite.pragma('integrity_check', { simple: true })).toBe('ok')
          expect(source.sqlite.pragma('foreign_key_check')).toEqual([])
          passed = true
          return
        }
        fillVolume(filler)
        const previousChanges = changes()
        const input = {
          ...setupInput.school,
          nameTh: 'write after space restored',
          expectedUpdatedAt: before.updatedAt,
        }
        let failure: unknown
        try {
          schools.update(1, input)
        } catch (error) {
          failure = error
        }
        const error = failure as { code?: string; cause?: { code?: string } } | undefined
        expect([error?.code, error?.cause?.code]).toContain('SQLITE_FULL')
        // Both the business row and audit INSERT executed; failure at commit must roll both back.
        expect(changes()).toBeGreaterThanOrEqual(previousChanges + 2)
        expect(source.sqlite.inTransaction).toBe(false)
        expect(schools.get(1)).toEqual(before)
        expect(audits()).toEqual(beforeAudits)
        expect(source.sqlite.pragma('integrity_check', { simple: true })).toBe('ok')
        expect(source.sqlite.pragma('foreign_key_check')).toEqual([])
        rmSync(filler)
        const saved = schools.update(1, input)
        expect(saved.nameTh).toBe(input.nameTh)
        expect(saved.updatedAt > before.updatedAt).toBe(true)
        expect(audits()).toHaveLength(beforeAudits.length + 1)
        expect(source.sqlite.pragma('wal_checkpoint(TRUNCATE)')).toEqual([
          { busy: 0, log: 0, checkpointed: 0 },
        ])
        auth.clear()
        source.close()
        source = openDatabase(primary, migrations)
        expect(source.sqlite.prepare('SELECT name_th FROM school').get()).toEqual({
          name_th: input.nameTh,
        })
        expect(audits()).toHaveLength(beforeAudits.length + 1)
        expect(source.sqlite.pragma('integrity_check', { simple: true })).toBe('ok')
        expect(source.sqlite.pragma('foreign_key_check')).toEqual([])
        passed = true
        return
      }
      const staged = await stageRestore(primary, mount, migrations, schoolId),
        folder = restoreFolder(mount, staged.id)
      source.sqlite.prepare('UPDATE school SET name_th=?').run('latest original')
      await createSnapshot(source.sqlite, join(folder, 'safety.db'), () => {}, schoolId)
      // A stopped portable copy on the host serves as the backup source while only the image fills.
      const hostSource = join(root, 'source.db')
      await createSnapshot(source.sqlite, hostSource, () => {}, schoolId)
      source.close()
      source = undefined
      const original = await fileDigest(primary),
        candidate = await fileDigest(join(folder, 'candidate.db')),
        safety = await fileDigest(join(folder, 'safety.db'))
      const filler = join(mount, 'filler')
      fillVolume(filler)
      await expect(recordRestoreIntent(mount, staged)).rejects.toHaveProperty('code', 'ENOSPC')
      expect(existsSync(join(mount, 'restore-journal.json'))).toBe(false)
      source = openDatabase(hostSource, migrations)
      const sourceHash = await fileDigest(hostSource)
      const sourceWal = existsSync(hostSource + '-wal')
        ? await fileDigest(hostSource + '-wal')
        : undefined
      await expect(
        createSnapshot(source.sqlite, join(mount, 'manual.db'), () => {}, schoolId),
      ).rejects.toMatchObject({ code: expect.stringMatching(/^(ENOSPC|SQLITE_FULL)$/) })
      expect(existsSync(join(mount, 'manual.db'))).toBe(false)
      expect(await fileDigest(hostSource)).toBe(sourceHash)
      expect(
        existsSync(hostSource + '-wal') ? await fileDigest(hostSource + '-wal') : undefined,
      ).toBe(sourceWal)
      expect(source.sqlite.pragma('integrity_check', { simple: true })).toBe('ok')
      source.close()
      source = undefined
      expect(await fileDigest(primary)).toBe(original)
      expect(await fileDigest(join(folder, 'candidate.db'))).toBe(candidate)
      expect(await fileDigest(join(folder, 'safety.db'))).toBe(safety)
      rmSync(filler)
      source = openDatabase(hostSource, migrations)
      await createSnapshot(source.sqlite, join(mount, 'manual.db'), () => {}, schoolId)
      source.close()
      source = undefined
      verifySnapshot(join(mount, 'manual.db'), schoolId)
      await recordRestoreIntent(mount, staged)
      expect(await recoverOfflineRestore(mount)).toBe('complete')
      expect(await fileDigest(primary)).toBe(candidate)
      expect(await fileDigest(join(folder, 'previous.db'))).toBe(original)
      expect(await fileDigest(join(folder, 'safety.db'))).toBe(safety)
      verifySnapshot(primary, schoolId)
      passed = true
    } finally {
      if (source?.sqlite.open) source.close()
      if (mounted) disk('detach', mount)
      if (passed) rmSync(root, { recursive: true, force: true })
      else console.error(`Owned disk-fault fixture retained: ${root}`)
    }
  },
  90_000,
)
