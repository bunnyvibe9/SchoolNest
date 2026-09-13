import { utilityProcess } from 'electron'
import { randomUUID } from 'node:crypto'
import { mkdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { restoreFolder, type StagedRestore } from './restore-stage'
import type { SnapshotFiles } from './backup'
import {
  restoreWorkerResponse,
  type WorkerRequest,
  type WorkerResponse,
} from './restore-worker-protocol'

const failure = (code: string) => Object.assign(new Error(code), { code })
function runWorker(input: WorkerRequest): Promise<StagedRestore | null> {
  return new Promise((resolve, reject) => {
    const child = utilityProcess.fork(join(__dirname, 'restore-worker.cjs'), [], {
      serviceName:
        input.operation === 'stage'
          ? 'School restore preparation'
          : input.operation === 'intent'
            ? 'School restore journal'
            : 'School snapshot validation',
      stdio: 'ignore',
      execArgv: [],
    })
    let response: WorkerResponse | undefined, error: Error | undefined
    const fail = (code: string) => {
      error ??= failure(code)
      child.kill()
    }
    const timeout = setTimeout(() => fail('RESTORE_WORKER_TIMEOUT'), 10 * 60_000)
    child.once('spawn', () => {
      if (error) {
        child.kill()
        return
      }
      try {
        child.postMessage(input)
      } catch {
        fail('RESTORE_WORKER_FAILED')
      }
    })
    child.on('error', () => fail('RESTORE_WORKER_FAILED'))
    child.on('message', (raw: unknown) => {
      const parsed = restoreWorkerResponse.safeParse(raw)
      if (
        response ||
        !parsed.success ||
        (parsed.data.ok &&
          (input.operation === 'stage'
            ? !parsed.data.result ||
              parsed.data.result.id !== input.id ||
              parsed.data.result.schoolId !== input.schoolId
            : parsed.data.result !== null))
      ) {
        fail('RESTORE_WORKER_PROTOCOL_ERROR')
        return
      }
      response = parsed.data
      try {
        child.postMessage('finish')
      } catch {
        fail('RESTORE_WORKER_FAILED')
      }
    })
    child.once('exit', (code) => {
      clearTimeout(timeout)
      if (error) reject(error)
      else if (response && !response.ok) reject(failure(response.code))
      else if (code !== 0 || !response?.ok) reject(failure('RESTORE_WORKER_EXIT'))
      else resolve(response.result)
    })
  })
}
export async function stageRestoreInUtility(
  sourceFile: string,
  root: string,
  migrationsFolder: string,
  schoolId: string,
): Promise<StagedRestore> {
  const id = randomUUID(),
    folder = restoreFolder(root, id)
  mkdirSync(dirname(folder), { recursive: true, mode: 0o700 })
  mkdirSync(folder, { mode: 0o700 })
  try {
    return (await runWorker({
      operation: 'stage',
      id,
      sourceFile,
      root,
      migrationsFolder,
      schoolId,
    }))!
  } catch (error) {
    // Only this newly-owned staging folder, and only after exit or synchronous fork failure.
    rmSync(folder, { recursive: true, force: true })
    throw error
  }
}
// Post-close intent may already be durable even if the child subsequently fails.
// The controller must retain every recovery file and restart; never clean up here.
export async function recordRestoreIntentInUtility(root: string, staged: StagedRestore) {
  await runWorker({ operation: 'intent', root, staged })
}
// Verification never owns/deletes the target. Publication cleanup belongs to createSnapshot.
export const snapshotFilesInUtility: SnapshotFiles = {
  async verify(file, schoolId) {
    await runWorker({ operation: 'verify', file, schoolId })
  },
  async finalize(file, schoolId) {
    await runWorker({ operation: 'finalize', file, schoolId })
  },
}
