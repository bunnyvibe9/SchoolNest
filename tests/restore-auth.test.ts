import { beforeEach, afterEach, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { openDatabase } from '../src/main/database/database'
import { AuthRepository } from '../src/main/repositories/auth.repository'
import { AuthService } from '../src/main/services/auth.service'
import { SetupService } from '../src/main/services/setup.service'
import { setupInput } from './fixtures'
import { IpcMaintenance } from '../src/main/ipc/maintenance'
let folder: string,
  connection: ReturnType<typeof openDatabase>,
  auth: AuthService,
  id: string,
  now: number
beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'school-restore-auth-'))
  connection = openDatabase(join(folder, 'school.db'), resolve('src/main/database/migrations'))
  await new SetupService(connection.db).complete(setupInput)
  now = 1000
  auth = new AuthService(new AuthRepository(connection.db), () => now)
  id = (await auth.login(1, setupInput.admin)).id
})
afterEach(() => {
  auth.clear()
  connection.close()
  rmSync(folder, { recursive: true, force: true })
})
it('reauthenticates only the current school-authorized session without a login write or new session', async () => {
  const before = connection.sqlite.prepare('SELECT * FROM app_user WHERE id=?').get(id)
  const gate = new IpcMaintenance()
  await gate.run(async () => {
    expect(await auth.reauthenticateRestore(1, setupInput.admin.password)).toMatchObject({ id })
    const release = await gate.drain()
    release()
  })
  expect(connection.sqlite.prepare('SELECT * FROM app_user WHERE id=?').get(id)).toEqual(before)
  await expect(auth.reauthenticateRestore(2, setupInput.admin.password)).rejects.toMatchObject({
    code: 'UNAUTHENTICATED',
  })
  expect(auth.current(2)).toBeNull()
  await expect(auth.reauthenticateRestore(1, 'x'.repeat(129))).rejects.toThrow()
})
it('shares exponential password throttling with login, resetting only after successful verification', async () => {
  await expect(auth.reauthenticateRestore(1, 'wrong')).rejects.toMatchObject({
    code: 'UNAUTHENTICATED',
  })
  await expect(auth.login(2, setupInput.admin)).rejects.toMatchObject({ code: 'FORBIDDEN' })
  now += 1000
  await expect(auth.login(2, { username: 'missing', password: 'wrong' })).rejects.toMatchObject({
    code: 'UNAUTHENTICATED',
  })
  now += 1999
  await expect(auth.reauthenticateRestore(1, setupInput.admin.password)).rejects.toMatchObject({
    code: 'FORBIDDEN',
  })
  now += 1
  await auth.reauthenticateRestore(1, setupInput.admin.password)
  await expect(auth.reauthenticateRestore(1, 'wrong')).rejects.toMatchObject({
    code: 'UNAUTHENTICATED',
  })
  now += 1000
  await auth.reauthenticateRestore(1, setupInput.admin.password)
})
it('serializes password work across login and restore verification', async () => {
  const first = auth.reauthenticateRestore(1, setupInput.admin.password)
  await expect(auth.reauthenticateRestore(1, setupInput.admin.password)).rejects.toMatchObject({
    code: 'FORBIDDEN',
  })
  await expect(auth.login(2, setupInput.admin)).rejects.toMatchObject({ code: 'FORBIDDEN' })
  await first
  await auth.login(2, setupInput.admin)
})
it.each([
  'logout',
  'clear',
  'invalidate',
  'password',
  'inactive',
  'grant',
  'scope',
  'expire',
] as const)('rejects %s changes during asynchronous password verification', async (change) => {
  const pending = auth.reauthenticateRestore(1, setupInput.admin.password)
  if (change === 'logout') auth.logout(1)
  if (change === 'clear') auth.clear()
  if (change === 'invalidate') auth.invalidateUser(id)
  if (change === 'password')
    connection.sqlite.prepare("UPDATE app_user SET password_hash='changed' WHERE id=?").run(id)
  if (change === 'inactive')
    connection.sqlite.prepare('UPDATE app_user SET active=0 WHERE id=?').run(id)
  if (change === 'grant')
    connection.sqlite
      .prepare("DELETE FROM role_permission WHERE permission_code='backup.restore'")
      .run()
  if (change === 'scope')
    connection.sqlite
      .prepare("UPDATE role_permission SET scope='assigned' WHERE permission_code='backup.restore'")
      .run()
  if (change === 'expire') now += 31 * 60_000
  await expect(pending).rejects.toMatchObject({
    code: ['grant', 'scope'].includes(change) ? 'FORBIDDEN' : 'UNAUTHENTICATED',
  })
  if (['logout', 'clear', 'invalidate', 'inactive', 'expire'].includes(change))
    expect(auth.current(1)).toBeNull()
})
