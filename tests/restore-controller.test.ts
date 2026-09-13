import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import Database from 'better-sqlite3'
import { performance } from 'node:perf_hooks'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { openDatabase } from '../src/main/database/database'
import { AuthRepository } from '../src/main/repositories/auth.repository'
import { AuthService } from '../src/main/services/auth.service'
import { BackupService } from '../src/main/services/backup.service'
import { RestoreService } from '../src/main/services/restore.service'
import { IpcMaintenance } from '../src/main/ipc/maintenance'
import { SetupService } from '../src/main/services/setup.service'
import { recoverOfflineRestore, recordRestoreIntent } from '../src/main/database/restore-journal'
import { restoreFolder, stageRestore } from '../src/main/database/restore-stage'
import { setupInput } from './fixtures'
import { localSnapshotFiles } from '../src/main/database/backup'
let root: string,
  connection: ReturnType<typeof openDatabase>,
  auth: AuthService,
  backups: BackupService,
  service: RestoreService,
  gate: IpcMaintenance
const migrations = resolve('src/main/database/migrations')
beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'school-restore-controller-'))
  connection = openDatabase(join(root, 'school.db'), migrations)
  await new SetupService(connection.db).complete(setupInput)
  auth = new AuthService(new AuthRepository(connection.db))
  await auth.login(1, setupInput.admin)
  backups = new BackupService(
    connection.db,
    connection.sqlite,
    auth,
    join(root, 'backups'),
    () => {},
  )
  gate = new IpcMaintenance()
  service = new RestoreService(
    connection,
    auth,
    backups,
    gate,
    root,
    migrations,
    () => {},
    stageRestore,
  )
})
afterEach(async () => {
  vi.restoreAllMocks()
  service.clear()
  await service.whenIdle()
  backups.stop()
  await backups.whenIdle()
  auth.clear()
  if (connection.sqlite.open) connection.close()
  rmSync(root, { recursive: true, force: true })
})
function signal() {
  let done!: () => void
  const ready = new Promise<void>((resolve) => {
    done = resolve
  })
  return { ready, done }
}
function draining() {
  const entered = signal(),
    original = gate.drain.bind(gate)
  vi.spyOn(gate, 'drain').mockImplementationOnce(() => {
    const result = original()
    entered.done()
    return result
  })
  return entered.ready
}
async function preview() {
  return service.prepare(1, service.begin(1), join(root, 'school.db'))
}
function commit(token: string) {
  return gate.run(() =>
    service.commit(1, { token, password: setupInput.admin.password, confirmed: true }),
  )
}
it('drains work, captures latest safety data, resets sessions and publishes a recoverable one-time intent', async () => {
  const staged = await preview()
  let finish!: () => void
  const work = gate.run(async () => {
    await new Promise<void>((resolve) => {
      finish = resolve
    })
    connection.sqlite.prepare('UPDATE school SET name_th=?').run('ล่าสุดก่อนกู้คืน')
  })
  const entered = draining(),
    done = commit(staged.token)
  await entered
  expect(gate.locked).toBe(true)
  expect(connection.sqlite.open).toBe(true)
  await expect(gate.run(() => connection.sqlite.prepare('SELECT 1').get())).rejects.toMatchObject({
    code: 'CONFLICT',
  })
  finish()
  await work
  await done
  expect(service.restartRequired).toBe(true)
  expect(connection.sqlite.open).toBe(false)
  expect(auth.current(1)).toBeNull()
  expect(gate.locked).toBe(true)
  const folder = restoreFolder(root, staged.token)
  service.clear()
  expect(existsSync(join(folder, 'candidate.db'))).toBe(true)
  const safety = new Database(join(folder, 'safety.db'), { readonly: true, fileMustExist: true })
  try {
    expect(safety.prepare('SELECT name_th FROM school').get()).toMatchObject({
      name_th: 'ล่าสุดก่อนกู้คืน',
    })
    expect(
      safety.prepare("SELECT count(*) AS n FROM audit_log WHERE action='restore.request'").get(),
    ).toEqual({ n: 1 })
  } finally {
    safety.close()
  }
  expect(await recoverOfflineRestore(root)).toBe('complete')
})
it('installs the prepared candidate on startup with an audit, retaining the original and safety snapshot', async () => {
  const staged = await preview()
  connection.sqlite.prepare('UPDATE school SET name_th=?').run('ก่อนแทนที่')
  await commit(staged.token)
  expect(await recoverOfflineRestore(root)).toBe('complete')
  const restored = openDatabase(join(root, 'school.db'), migrations)
  try {
    expect(restored.sqlite.prepare('SELECT name_th FROM school').get()).toEqual({
      name_th: setupInput.school.nameTh,
    })
    expect(
      restored.sqlite
        .prepare("SELECT user_id, new_data FROM audit_log WHERE action='restore.prepared'")
        .get(),
    ).toMatchObject({ user_id: null, new_data: expect.stringContaining(staged.token) })
  } finally {
    restored.close()
  }
  const folder = restoreFolder(root, staged.token)
  expect(existsSync(join(folder, 'previous.db'))).toBe(true)
  expect(existsSync(join(folder, 'safety.db'))).toBe(true)
  await expect(commit(staged.token)).rejects.toMatchObject({ code: 'CONFLICT' })
})
it('binds previews to sender and exact login session, and consumes native-selection tickets', async () => {
  const ticket = service.begin(1)
  const staged = await service.prepare(1, ticket, join(root, 'school.db'))
  await expect(service.prepare(1, ticket, join(root, 'school.db'))).rejects.toMatchObject({
    code: 'FORBIDDEN',
  })
  await auth.login(2, setupInput.admin)
  expect(() => service.discard(2, { token: staged.token })).toThrow()
  await auth.login(1, setupInput.admin)
  await expect(commit(staged.token)).rejects.toMatchObject({ code: 'FORBIDDEN' })
  expect(connection.sqlite.open).toBe(true)
  service.clear()
  expect(existsSync(restoreFolder(root, staged.token))).toBe(false)
})
it('does not close or consume a preview for an incorrect password or unconfirmed payload', async () => {
  const staged = await preview()
  await expect(
    gate.run(() => service.commit(1, { token: staged.token, password: 'wrong', confirmed: true })),
  ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
  await expect(
    gate.run(() =>
      service.commit(1, {
        token: staged.token,
        password: setupInput.admin.password,
        confirmed: false as never,
      }),
    ),
  ).rejects.toThrow()
  expect(gate.locked).toBe(false)
  expect(connection.sqlite.open).toBe(true)
  expect(existsSync(join(root, 'restore-journal.json'))).toBe(false)
  service.discard(1, { token: staged.token })
  expect(existsSync(restoreFolder(root, staged.token))).toBe(false)
})
it.each(['audit', 'candidate', 'revocation'] as const)(
  'abandons %s failure before closing and releases maintenance',
  async (kind) => {
    const staged = await preview()
    if (kind === 'audit')
      connection.sqlite.exec(
        "CREATE TRIGGER reject_restore BEFORE INSERT ON audit_log WHEN NEW.action='restore.request' BEGIN SELECT RAISE(ABORT,'failure'); END",
      )
    if (kind === 'candidate')
      writeFileSync(join(restoreFolder(root, staged.token), 'candidate.db'), 'changed')
    let finish!: () => void
    const work = gate.run(async () => {
      await new Promise<void>((resolve) => {
        finish = resolve
      })
      if (kind === 'revocation') auth.clear()
    })
    const entered = draining(),
      result = commit(staged.token)
    const rejected = expect(result).rejects.toThrow()
    await entered
    expect(gate.locked).toBe(true)
    finish()
    await work
    await rejected
    expect(connection.sqlite.open).toBe(true)
    expect(service.restartRequired).toBe(false)
    expect(gate.locked).toBe(false)
    expect(existsSync(join(root, 'restore-journal.json'))).toBe(false)
    expect(existsSync(restoreFolder(root, staged.token))).toBe(false)
  },
)
it('retains recovery files and forces restart when journal publication fails after SQLite closes', async () => {
  const staged = await preview()
  writeFileSync(join(root, 'restore-journal.json'), '{invalid')
  await expect(commit(staged.token)).rejects.toThrow()
  expect(service.restartRequired).toBe(true)
  expect(gate.locked).toBe(true)
  expect(connection.sqlite.open).toBe(false)
  expect(auth.current(1)).toBeNull()
  service.clear()
  expect(existsSync(join(restoreFolder(root, staged.token), 'safety.db'))).toBe(true)
  expect(readFileSync(join(root, 'restore-journal.json'), 'utf8')).toBe('{invalid')
})
it('rejects expired previews and clears a staging job invalidated during its online copy', async () => {
  const staged = await preview()
  vi.spyOn(performance, 'now').mockReturnValue(Number.MAX_SAFE_INTEGER)
  await expect(commit(staged.token)).rejects.toMatchObject({ code: 'CONFLICT' })
  vi.restoreAllMocks()
  service.clear()
  const pending = service.prepare(1, service.begin(1), join(root, 'school.db'))
  await Promise.resolve()
  expect(() => service.begin(1)).toThrow()
  service.clear()
  await expect(pending).rejects.toMatchObject({ code: 'FORBIDDEN' })
  expect(connection.sqlite.open).toBe(true)
  expect(service.busy).toBe(false)
})
it('denies selection without school restore permission before creating a private copy', () => {
  connection.sqlite
    .prepare("DELETE FROM role_permission WHERE permission_code='backup.restore'")
    .run()
  expect(() => service.begin(1)).toThrow()
  expect(existsSync(join(root, '.restore'))).toBe(false)
})
it('waits for the separate backup drain and refuses new work until the commit ends', async () => {
  const staged = await preview()
  let finish!: () => void
  const entered = signal(),
    stop = vi.spyOn(backups, 'stop')
  vi.spyOn(backups, 'whenIdle').mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve
        entered.done()
      }),
  )
  const result = commit(staged.token)
  await entered.ready
  expect(stop).toHaveBeenCalled()
  expect(connection.sqlite.open).toBe(true)
  expect(service.busy).toBe(true)
  expect(() => service.begin(1)).toThrow()
  finish()
  await result
  expect(service.busy).toBe(false)
  expect(await recoverOfflineRestore(root)).toBe('complete')
})
it('cancels safely when renderer/session cleanup occurs while the fresh safety snapshot is copying', async () => {
  const staged = await preview()
  let finish!: () => void
  const entered = signal(),
    original = connection.sqlite.backup.bind(connection.sqlite)
  vi.spyOn(connection.sqlite, 'backup').mockImplementationOnce(async (...args) => {
    await new Promise<void>((resolve) => {
      finish = resolve
      entered.done()
    })
    return original(...args)
  })
  const result = commit(staged.token),
    rejected = expect(result).rejects.toThrow()
  await entered.ready
  service.clear()
  auth.clear()
  expect(existsSync(join(restoreFolder(root, staged.token), 'candidate.db'))).toBe(true)
  finish()
  await rejected
  expect(connection.sqlite.open).toBe(true)
  expect(gate.locked).toBe(false)
  expect(service.restartRequired).toBe(false)
  expect(existsSync(join(root, 'restore-journal.json'))).toBe(false)
  expect(existsSync(restoreFolder(root, staged.token))).toBe(false)
})
it.each(['verify', 'finalize'] as const)(
  'rechecks the session after asynchronous commit %s before publication',
  async (phase) => {
    const entered = signal(),
      release = signal()
    service = new RestoreService(
      connection,
      auth,
      backups,
      gate,
      root,
      migrations,
      () => {},
      stageRestore,
      {
        ...localSnapshotFiles,
        async [phase](file: string, schoolId?: string) {
          await localSnapshotFiles[phase](file, schoolId)
          entered.done()
          await release.ready
        },
      },
    )
    const staged = await preview()
    const pending = commit(staged.token)
    const rejected = expect(pending).rejects.toHaveProperty('code', 'UNAUTHENTICATED')
    await entered.ready
    expect(service.busy).toBe(true)
    expect(gate.locked).toBe(true)
    auth.logout(1)
    release.done()
    await rejected
    expect(connection.sqlite.open).toBe(true)
    expect(gate.locked).toBe(false)
    expect(service.restartRequired).toBe(false)
    expect(existsSync(restoreFolder(root, staged.token))).toBe(false)
    expect(
      connection.sqlite
        .prepare("SELECT count(*) AS n FROM audit_log WHERE action='restore.request'")
        .get(),
    ).toEqual({ n: 0 })
  },
)
it('retains the lock and all files when an intent helper fails after durable publication', async () => {
  service = new RestoreService(
    connection,
    auth,
    backups,
    gate,
    root,
    migrations,
    () => {},
    stageRestore,
    localSnapshotFiles,
    async (root, staged) => {
      expect(connection.sqlite.open).toBe(false)
      await recordRestoreIntent(root, staged)
      throw Object.assign(Error('RESTORE_WORKER_EXIT'), { code: 'RESTORE_WORKER_EXIT' })
    },
  )
  const staged = await preview()
  await expect(commit(staged.token)).rejects.toHaveProperty('code', 'RESTORE_WORKER_EXIT')
  expect(service.restartRequired).toBe(true)
  expect(gate.locked).toBe(true)
  expect(auth.current(1)).toBeNull()
  service.clear()
  for (const name of ['candidate.db', 'safety.db'])
    expect(existsSync(join(restoreFolder(root, staged.token), name))).toBe(true)
  expect(JSON.parse(readFileSync(join(root, 'restore-journal.json'), 'utf8')).phase).toBe(
    'prepared',
  )
  await expect(recoverOfflineRestore(root)).resolves.toBe('complete')
  const restored = openDatabase(join(root, 'school.db'), migrations)
  try {
    expect(restored.sqlite.pragma('integrity_check', { simple: true })).toBe('ok')
  } finally {
    restored.close()
  }
})
it('hides another school recovery record and never reveals its safety path', async () => {
  writeFileSync(
    join(root, 'restore-journal.json'),
    JSON.stringify({
      version: 1,
      phase: 'complete',
      id: '00000000-0000-4000-8000-000000000001',
      schoolId: '00000000-0000-4000-8000-000000000002',
      original: '1'.repeat(64),
      candidate: '2'.repeat(64),
      safety: '3'.repeat(64),
    }),
  )
  expect(service.latest(1)).toBeNull()
  await expect(service.safety(1)).rejects.toThrow()
})
it('checks the retained safety fingerprint before revealing it after a restart', async () => {
  const staged = await preview()
  await commit(staged.token)
  await recoverOfflineRestore(root)
  const current = openDatabase(join(root, 'school.db'), migrations)
  const nextAuth = new AuthService(new AuthRepository(current.db))
  try {
    await nextAuth.login(1, setupInput.admin)
    const nextBackups = new BackupService(
      current.db,
      current.sqlite,
      nextAuth,
      join(root, 'backups'),
      () => {},
    )
    const entered = signal(),
      release = signal()
    let held = false
    const next = new RestoreService(
      current,
      nextAuth,
      nextBackups,
      new IpcMaintenance(),
      root,
      migrations,
      () => {},
      stageRestore,
      {
        ...localSnapshotFiles,
        async verify(file, schoolId) {
          await localSnapshotFiles.verify(file, schoolId)
          if (held) {
            entered.done()
            await release.ready
          }
        },
      },
    )
    const path = join(restoreFolder(root, staged.token), 'safety.db')
    expect(await next.safety(1)).toBe(path)
    held = true
    const revealing = next.safety(1)
    const rejected = expect(revealing).rejects.toHaveProperty('code', 'UNAUTHENTICATED')
    await entered.ready
    expect(next.busy).toBe(true)
    let idle = false
    const waiting = next.whenIdle().then(() => {
      idle = true
    })
    await Promise.resolve()
    expect(idle).toBe(false)
    nextAuth.logout(1)
    release.done()
    await rejected
    await waiting
    expect(next.busy).toBe(false)
    await nextAuth.login(1, setupInput.admin)
    const safety = new Database(path)
    try {
      safety.prepare('UPDATE school SET name_th=?').run('modified but valid SQLite')
    } finally {
      safety.close()
    }
    await expect(next.safety(1)).rejects.toMatchObject({ code: 'CONFLICT' })
  } finally {
    nextAuth.clear()
    current.close()
  }
})
