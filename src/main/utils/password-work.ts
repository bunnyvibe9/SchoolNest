import { Worker } from 'node:worker_threads'

// Fixed, trusted code, not renderer input. Secrets travel only over the private port.
// No app/SQLite/Electron modules or filesystem access are needed in this thread.
const code = `
const { parentPort } = require('node:worker_threads')
const { scryptSync } = require('node:crypto')
parentPort.once('message', ({ password, salt }) => {
  let key
  try {
    if (typeof password !== 'string' || password.length > 1024 ||
        !(salt instanceof Uint8Array) || salt.length !== 16) throw Error()
    key = scryptSync(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 })
    parentPort.postMessage(key)
  } catch { parentPort.postMessage(null) }
  finally { key?.fill(0); parentPort.close() }
})
`
const failure = (code: string) => Object.assign(new Error(code), { code })
let pending = 0,
  tail = Promise.resolve()
function run(password: string, salt: Buffer, deadline: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const remaining = deadline - performance.now()
    if (remaining <= 0) {
      reject(failure('PASSWORD_WORKER_TIMEOUT'))
      return
    }
    let worker: Worker
    try {
      worker = new Worker(code, { eval: true, execArgv: [], stdout: true, stderr: true })
    } catch {
      reject(failure('PASSWORD_WORKER_FAILED'))
      return
    }
    worker.stdout.resume()
    worker.stderr.resume()
    let key: Buffer | undefined, error: Error | undefined
    const fail = (code: string) => {
      error ??= failure(code)
      void worker.terminate().catch(() => {})
    }
    const timer = setTimeout(() => fail('PASSWORD_WORKER_TIMEOUT'), remaining)
    worker.on('error', () => fail('PASSWORD_WORKER_FAILED'))
    worker.on('message', (value: unknown) => {
      if (key || !(value instanceof Uint8Array) || value.length !== 64) {
        fail('PASSWORD_WORKER_PROTOCOL_ERROR')
        return
      }
      key = Buffer.from(value)
      value.fill(0)
    })
    worker.once('exit', (code) => {
      clearTimeout(timer)
      if (error || code !== 0 || !key) {
        key?.fill(0)
        reject(error ?? failure('PASSWORD_WORKER_EXIT'))
      } else resolve(key)
    })
    try {
      worker.postMessage({ password, salt })
    } catch {
      fail('PASSWORD_WORKER_FAILED')
    }
  })
}
export function derivePassword(password: string, salt: Buffer): Promise<Buffer> {
  if (typeof password !== 'string' || password.length > 1024 || salt.length !== 16)
    return Promise.reject(failure('PASSWORD_INPUT_INVALID'))
  if (pending >= 16) return Promise.reject(failure('PASSWORD_WORKER_BUSY'))
  const deadline = performance.now() + 30_000
  pending++
  // ponytail: one derivation at a time, at most16 admitted requests; size a pool only if measured demand warrants it.
  const job = tail
    .then(() => run(password, salt, deadline))
    .finally(() => {
      pending--
    })
  tail = job.then(
    () => {},
    () => {},
  )
  return job
}
export const passwordWork = { whenIdle: () => tail }
