import { beforeEach, expect, it, vi } from 'vitest'
const electron = vi.hoisted(() => ({
  app: { quit: vi.fn() },
  dialog: { showOpenDialog: vi.fn(), showMessageBox: vi.fn(), showErrorBox: vi.fn() },
  shell: { showItemInFolder: vi.fn() },
}))
vi.mock('electron', () => electron)
import type { BrowserWindow } from 'electron'
import type { RestoreService } from '../src/main/services/restore.service'
import type { IpcRegistrar } from '../src/main/ipc/register'
import { registerRestoreIpc } from '../src/main/ipc/restore.ipc'
import { AppError } from '../src/main/utils/errors'
const token = '00000000-0000-4000-8000-000000000001'
const preview = {
  token,
  fileName: 'backup.db',
  expiresAt: '2030-01-01T00:00:00.000Z',
  sourceMigrations: 16,
  migrations: 16,
}
let closed: boolean, calls: Map<string, (input: unknown, sender: number) => unknown>
const service = {
  begin: vi.fn(),
  prepare: vi.fn(),
  review: vi.fn(),
  commit: vi.fn(),
  discard: vi.fn(),
  latest: vi.fn(),
  safety: vi.fn(),
  restartRequired: false,
}
beforeEach(() => {
  vi.resetAllMocks()
  closed = false
  service.restartRequired = false
  service.begin.mockReturnValue({ ticket: true })
  service.review.mockReturnValue({ ...preview })
  service.prepare.mockResolvedValue({ ...preview })
  electron.dialog.showMessageBox.mockResolvedValue({ response: 0 })
  electron.dialog.showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] })
  calls = new Map()
  const handle: IpcRegistrar = (name, schema, operation) => {
    calls.set(name, (input, sender) => operation(schema.parse(input), sender))
  }
  registerRestoreIpc(
    handle,
    { isDestroyed: () => closed, webContents: { isDestroyed: () => closed } } as BrowserWindow,
    service as unknown as RestoreService,
  )
})
const invoke = (name: string, input: unknown = undefined) =>
  Promise.resolve().then(() => calls.get(`restore:${name}`)!(input, 1))
it('rejects untrusted payload shapes and checks authorization before opening a native picker', async () => {
  await expect(invoke('open', { path: '/supplied.db' })).rejects.toThrow()
  service.begin.mockImplementation(() => {
    throw new AppError('FORBIDDEN', 'denied')
  })
  await expect(invoke('open')).rejects.toMatchObject({ code: 'FORBIDDEN' })
  expect(electron.dialog.showOpenDialog).not.toHaveBeenCalled()
  await expect(invoke('commit', { token, password: 'pw', confirmed: false })).rejects.toThrow()
  expect(electron.dialog.showMessageBox).not.toHaveBeenCalled()
})
it('honors cancellation, uses only the Main-selected path and sanitizes incompatible snapshots', async () => {
  expect(await invoke('open')).toBeNull()
  expect(service.prepare).not.toHaveBeenCalled()
  electron.dialog.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: ['/chosen.db'] })
  expect(await invoke('open')).toEqual(preview)
  expect(service.prepare).toHaveBeenCalledWith(1, { ticket: true }, '/chosen.db')
  service.prepare.mockRejectedValue(
    Object.assign(Error('details'), { code: 'RESTORE_SCHEMA_MISMATCH' }),
  )
  await expect(invoke('open')).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
})
it('cancels native confirmation and rechecks window lifetime before committing', async () => {
  const input = { token, password: 'current secret', confirmed: true }
  expect(await invoke('commit', input)).toBeNull()
  expect(service.commit).not.toHaveBeenCalled()
  expect(service.review).toHaveBeenCalledWith(1, { token })
  expect(electron.dialog.showMessageBox.mock.calls[0]![1]).toMatchObject({
    defaultId: 0,
    cancelId: 0,
  })
  electron.dialog.showMessageBox.mockImplementation(async () => {
    closed = true
    return { response: 1 }
  })
  await expect(invoke('commit', input)).rejects.toMatchObject({ code: 'FORBIDDEN' })
  expect(service.commit).not.toHaveBeenCalled()
})
it('blocks duplicate submissions while a native dialog is open', async () => {
  let finish!: (value: { canceled: boolean; filePaths: string[] }) => void
  electron.dialog.showOpenDialog.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  const first = invoke('open')
  await Promise.resolve()
  await expect(invoke('open')).rejects.toMatchObject({ code: 'CONFLICT' })
  finish({ canceled: true, filePaths: [] })
  await first
})
it.each([false, true])(
  'requests quit after a post-close outcome, including ambiguous failure (%s)',
  async (failed) => {
    electron.dialog.showMessageBox.mockResolvedValue({ response: 1 })
    service.commit.mockImplementation(async () => {
      service.restartRequired = true
      if (failed) throw Error('disk')
      return { restartRequired: true }
    })
    const result = invoke('commit', { token, password: 'current secret', confirmed: true })
    if (failed) await expect(result).rejects.toThrow('disk')
    else expect(await result).toEqual({ restartRequired: true })
    await new Promise<void>((resolve) => setImmediate(resolve))
    expect(electron.app.quit).toHaveBeenCalledOnce()
    expect(electron.dialog.showErrorBox).toHaveBeenCalledTimes(failed ? 1 : 0)
  },
)
