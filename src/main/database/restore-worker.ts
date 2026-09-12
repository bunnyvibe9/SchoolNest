import { stageRestore } from './restore-stage'
import { restoreWorkerRequest, restoreWorkerResponse } from './restore-worker-protocol'

process.parentPort.once('message', async ({ data }) => {
  let response: typeof restoreWorkerResponse._output
  try {
    const input = restoreWorkerRequest.parse(data)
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
  // The parent acknowledges receipt before exit; no preview is published until exit.
  process.parentPort.once('message', ({ data }) =>
    process.exit(data === 'finish' && response.ok ? 0 : 1),
  )
  process.parentPort.postMessage(response)
})
