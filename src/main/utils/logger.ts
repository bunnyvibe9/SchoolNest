import { appendFileSync, existsSync, mkdirSync, renameSync, statSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

export function createLogger(folder: string) {
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  return (event: string, error?: unknown) => {
    const file = join(folder, error ? 'error.log' : 'app.log')
    // Only machine error codes: exception messages and payloads can contain personal data.
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String(error.code)
            .replace(/[^A-Z0-9_]/g, '')
            .slice(0, 64)
        : undefined
    try {
      if (existsSync(file) && statSync(file).size > 2 * 1024 * 1024) {
        if (existsSync(`${file}.3`)) unlinkSync(`${file}.3`)
        for (let i = 2; i >= 1; i--)
          if (existsSync(`${file}.${i}`)) renameSync(`${file}.${i}`, `${file}.${i + 1}`)
        renameSync(file, `${file}.1`)
      }
      appendFileSync(
        file,
        `${JSON.stringify({ at: new Date().toISOString(), event, code, correlationId: randomUUID() })}\n`,
        {
          mode: 0o600,
        },
      )
    } catch {
      console.error('Unable to write application log')
    }
  }
}
