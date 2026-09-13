import { recordRestoreIntent } from './restore-journal'
import { stageRestore } from './restore-stage'
import { finalizeSnapshot, verifySnapshot } from './backup'
import { restoreWorkerRequest, type WorkerResponse } from './restore-worker-protocol'

process.parentPort.once('message', async ({ data }) => {
  let response: WorkerResponse
  try {
    const input = restoreWorkerRequest.parse(data)
    if (input.operation === 'stage') {
      response = {
        ok: true,
        result: await stageRestore(
          input.sourceFile,
          input.root,
          input.migrationsFolder,
          input.schoolId,
          input.id,
        ),
      }
    } else if (input.operation === 'intent') {
      await recordRestoreIntent(input.root, input.staged)
      response = { ok: true, result: null }
    } else {
      if (input.operation === 'verify') verifySnapshot(input.file, input.schoolId)
      else finalizeSnapshot(input.file, input.schoolId)
      response = { ok: true, result: null }
    }
  } catch (error) {
    const code =
      typeof error === 'object' && error && 'code' in error
        ? String(error.code)
        : error instanceof Error
          ? error.message
          : ''
    response = {
      ok: false,
      code: /^[A-Z][A-Z0-9_]{0,79}$/.test(code) ? code : 'RESTORE_WORKER_FAILED',
    }
  }
  // The parent acknowledges receipt before exit; callers wait for exit before continuing.
  process.parentPort.once('message', ({ data }) =>
    process.exit(data === 'finish' && response.ok ? 0 : 1),
  )
  process.parentPort.postMessage(response)
})
