import { expect, it } from 'vitest'
import { IpcMaintenance } from '../src/main/ipc/maintenance'
function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
}
it('drains existing asynchronous work while excluding its owner and refusing new requests', async () => {
  const gate = new IpcMaintenance(),
    work = deferred(),
    entered = deferred()
  let wrote = false,
    forbidden = false,
    release!: () => void
  const old = gate.run(async () => {
    await work.promise
    wrote = true
  })
  const owner = gate.run(async () => {
    entered.resolve()
    release = await gate.drain()
    expect(wrote).toBe(true)
  })
  await entered.promise
  expect(gate.locked).toBe(true)
  await expect(
    gate.run(() => {
      forbidden = true
    }),
  ).rejects.toMatchObject({ code: 'CONFLICT' })
  expect(forbidden).toBe(false)
  work.resolve()
  await Promise.all([old, owner])
  // Completing the initiating request does not reopen a potentially closed database.
  expect(gate.locked).toBe(true)
  release()
  expect(await gate.run(() => 42)).toBe(42)
  await gate.run(async () => {
    const current = await gate.drain()
    release()
    expect(gate.locked).toBe(true) // stale release cannot unlock a different owner
    current()
  })
})
it('cleans up failed requests and drains without waiting for itself', async () => {
  const gate = new IpcMaintenance(),
    work = deferred()
  await expect(
    gate.run(() => {
      throw Error('sync')
    }),
  ).rejects.toThrow('sync')
  const old = gate.run(async () => {
    await work.promise
    throw Error('async')
  })
  const failed = expect(old).rejects.toThrow('async')
  const owner = gate.run(async () => {
    const release = await gate.drain()
    release()
  })
  work.resolve()
  await Promise.all([failed, owner])
  await gate.run(async () => {
    const release = await gate.drain()
    release()
  })
  expect(gate.locked).toBe(false)
})
it('rejects missing/stale request contexts and double acquisition', async () => {
  const gate = new IpcMaintenance(),
    later = deferred()
  await expect(gate.drain()).rejects.toMatchObject({ code: 'CONFLICT' })
  let stale!: Promise<() => void>
  await gate.run(() => {
    stale = later.promise.then(() => gate.drain())
  })
  const rejected = expect(stale).rejects.toMatchObject({ code: 'CONFLICT' })
  later.resolve()
  await rejected
  expect(gate.locked).toBe(false)
  await gate.run(async () => {
    const release = await gate.drain()
    await expect(gate.drain()).rejects.toMatchObject({ code: 'CONFLICT' })
    release()
  })
})
it('shutdown drains complete IPC continuations and stays locked after a restore release', async () => {
  const gate = new IpcMaintenance(),
    kdf = deferred(),
    write = deferred(),
    entered = deferred()
  let finished = false
  const operation = gate.run(async () => {
    await kdf.promise
    entered.resolve()
    await write.promise
    finished = true
  })
  const closing = gate.shutdown()
  await expect(gate.run(() => {})).rejects.toHaveProperty('code', 'CONFLICT')
  kdf.resolve()
  await entered.promise
  let idle = false
  void closing.then(() => {
    idle = true
  })
  await Promise.resolve()
  expect(idle).toBe(false)
  write.resolve()
  await Promise.all([operation, closing])
  expect(finished).toBe(true)
  expect(gate.locked).toBe(true)
  const other = new IpcMaintenance()
  let release!: () => void
  await other.run(async () => {
    release = await other.drain()
  })
  await other.shutdown()
  release()
  expect(other.locked).toBe(true)
})
