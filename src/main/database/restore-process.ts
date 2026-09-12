import { utilityProcess } from 'electron'
import { randomUUID } from 'node:crypto'
import { mkdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { restoreFolder, type StagedRestore } from './restore-stage'
import { restoreWorkerResponse } from './restore-worker-protocol'

const failure = (code: string) => Object.assign(new Error(code), { code })
export async function stageRestoreInUtility(
  sourceFile: string,
  root: string,
  migrationsFolder: string,
  schoolId: string,
): Promise<StagedRestore> {
  const id = randomUUID(),
    folder = restoreFolder(root, id)
  mkdirSync(dirname(folder), { recursive: true, mode: 0o700 })
  // Own the directory before spawning, including when the child never sends a result.
  mkdirSync(folder, { mode: 0o700 })
  try {
    return await new Promise<StagedRestore>((resolve, reject) => {
      const child = utilityProcess.fork(join(__dirname, 'restore-worker.cjs'), [], {
        serviceName: 'School restore preparation',
        stdio: 'ignore',
        execArgv: [],
      })
      let response: typeof restoreWorkerResponse._output | undefined
      let error: Error | undefined
      const fail = (code: string) => {
        error ??= failure(code)
        child.kill()
      }
      // Bound a hung child without weakening validation or increasing IPC/login timeouts.
      const timeout = setTimeout(() => fail('RESTORE_WORKER_TIMEOUT'), 10 * 60_000)
      child.once('spawn', () => {
        if (error) {
          child.kill()
          return
        }
        try {
          child.postMessage({ id, sourceFile, root, migrationsFolder, schoolId })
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
            (parsed.data.result.id !== id || parsed.data.result.schoolId !== schoolId))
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
  } catch (error) {
    // Only after exit (or a synchronous fork failure): no child can still write here.
    rmSync(folder, { recursive: true, force: true })
    throw error
  }
}
