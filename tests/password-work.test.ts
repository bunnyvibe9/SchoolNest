import { afterEach, expect, it, vi } from 'vitest'
import { EventEmitter } from 'node:events'
const Worker = vi.hoisted(() => vi.fn())
vi.mock('node:worker_threads', () => ({ Worker }))
import { derivePassword, passwordWork } from '../src/main/utils/password-work'
const salt = Buffer.alloc(16)
function child() {
  const worker = Object.assign(new EventEmitter(), {
    stdout: { resume: vi.fn() },
    stderr: { resume: vi.fn() },
    postMessage: vi.fn(),
    terminate: vi.fn().mockResolvedValue(1),
  })
  Worker.mockReturnValue(worker)
  return worker
}
afterEach(() => {
  vi.useRealTimers()
  Worker.mockReset()
})
it('bounds the queue, waits for exit, and drains all work before idle', async () => {
  const workers = Array.from({ length: 16 }, () => child())
  Worker.mockImplementation(() => workers[Worker.mock.calls.length - 1])
  const jobs = Array.from({ length: 16 }, () => derivePassword('synthetic', salt))
  await expect(derivePassword('synthetic', salt)).rejects.toHaveProperty(
    'code',
    'PASSWORD_WORKER_BUSY',
  )
  let idle = false
  const drained = passwordWork.whenIdle().then(() => {
    idle = true
  })
  for (let i = 0; i < 16; i++) {
    await vi.waitFor(() => expect(Worker).toHaveBeenCalledTimes(i + 1))
    const worker = workers[i]!
    worker.emit('message', new Uint8Array(64))
    await Promise.resolve()
    expect(idle).toBe(false)
    worker.emit('exit', 0)
    expect(await jobs[i]).toHaveLength(64)
    worker.removeAllListeners()
  }
  await drained
  expect(idle).toBe(true)
  const [source, options] = Worker.mock.calls[0]!
  expect(source).not.toContain('synthetic')
  expect(options).toEqual({ eval: true, execArgv: [], stdout: true, stderr: true })
})
it.each(['bad', 'duplicate', 'crash', 'late-exit', 'error', 'timeout'])(
  'fails closed for %s and waits for termination',
  async (mode) => {
    const worker = child()
    if (mode === 'timeout') vi.useFakeTimers()
    const job = derivePassword('synthetic', salt)
    const rejected = expect(job).rejects.toThrow(/^PASSWORD_WORKER_/)
    await Promise.resolve()
    if (mode === 'bad') worker.emit('message', 'secret untrusted output')
    if (mode === 'duplicate') {
      worker.emit('message', new Uint8Array(64))
      worker.emit('message', new Uint8Array(64))
    }
    if (mode === 'late-exit') worker.emit('message', new Uint8Array(64))
    if (mode === 'error') worker.emit('error', Error('secret error'))
    if (mode === 'timeout') await vi.advanceTimersByTimeAsync(30_000)
    let idle = false
    const drained = passwordWork.whenIdle().then(() => {
      idle = true
    })
    await Promise.resolve()
    expect(idle).toBe(false)
    if (mode !== 'crash' && mode !== 'late-exit') expect(worker.terminate).toHaveBeenCalled()
    worker.emit('exit', 1)
    await rejected
    await drained
  },
)
it('sanitizes constructor failure and allows a fresh request', async () => {
  Worker.mockImplementationOnce(() => {
    throw Error('secret native detail')
  })
  await expect(derivePassword('synthetic', salt)).rejects.toHaveProperty(
    'message',
    'PASSWORD_WORKER_FAILED',
  )
  const worker = child(),
    job = derivePassword('synthetic', salt)
  await Promise.resolve()
  worker.emit('message', new Uint8Array(64))
  worker.emit('exit', 0)
  await expect(job).resolves.toHaveLength(64)
})
it('expires queued jobs without spawning another thread', async () => {
  vi.useFakeTimers()
  const worker = child(),
    first = derivePassword('synthetic', salt),
    second = derivePassword('synthetic', salt)
  const rejected = [
    expect(first).rejects.toHaveProperty('code', 'PASSWORD_WORKER_TIMEOUT'),
    expect(second).rejects.toHaveProperty('code', 'PASSWORD_WORKER_TIMEOUT'),
  ]
  await Promise.resolve()
  await vi.advanceTimersByTimeAsync(30_000)
  worker.emit('exit', 1)
  await Promise.all(rejected)
  expect(Worker).toHaveBeenCalledTimes(1)
})
