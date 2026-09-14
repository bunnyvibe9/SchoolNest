import { parseArgs } from 'node:util'
import { resolve } from 'node:path'
import { Writable } from 'node:stream'
import { createInterface } from 'node:readline/promises'
import { prepareDisasterRecovery } from '../src/main/database/disaster-recovery'
import { loginSchema } from '../src/shared/schemas/setup'
async function hidden(label: string) {
  if (!process.stdin.isTTY) throw Error('RECOVERY_TTY_REQUIRED')
  const output = new Writable({
    write(_chunk, _encoding, done) {
      done()
    },
  })
  const rl = createInterface({ input: process.stdin, output, terminal: true, historySize: 0 })
  const abort = new AbortController()
  rl.once('SIGINT', () => abort.abort())
  rl.once('close', () => abort.abort())
  process.stdout.write(`${label} (hidden): `)
  try {
    return await rl.question('', { signal: abort.signal })
  } finally {
    rl.close()
    output.destroy()
    process.stdout.write('\n')
  }
}
async function main() {
  const { values } = parseArgs({
    options: {
      source: { type: 'string' },
      destination: { type: 'string' },
      'school-id': { type: 'string' },
      sha256: { type: 'string' },
      'credentials-stdin': { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
    strict: true,
    allowPositionals: false,
  })
  if (values.help) {
    console.log(
      'yarn recovery:prepare --source BACKUP --destination NEW_FOLDER --school-id UUID --sha256 SHA256\nOperator-only. Close SchoolNest (including any older School Manager instance). Never replaces or activates an existing profile.\nDefault: hidden credential prompts. --credentials-stdin: bounded JSON for supervised automation only.',
    )
    return
  }
  if (!values.source || !values.destination || !values['school-id'] || !values.sha256)
    throw Error('RECOVERY_ARGUMENTS_REQUIRED')
  let credentials: unknown
  if (values['credentials-stdin']) {
    let data = ''
    process.stdin.setEncoding('utf8')
    for await (const chunk of process.stdin) {
      data += chunk.toString('utf8')
      if (Buffer.byteLength(data) > 4096) throw Error('RECOVERY_INPUT_LIMIT')
    }
    credentials = JSON.parse(data)
  } else
    credentials = {
      username: await hidden('Backup account'),
      password: await hidden('Backup password'),
    }
  const result = await prepareDisasterRecovery(
    {
      source: values.source,
      destination: values.destination,
      schoolId: values['school-id'],
      sha256: values.sha256,
      credentials: loginSchema.parse(credentials),
    },
    resolve('src/main/database/migrations'),
  )
  console.log(JSON.stringify(result))
  console.log(
    'Prepared only. Existing profile/source unchanged. Follow docs/DISASTER_RECOVERY.md before activation.',
  )
}
main().catch((error) => {
  const code = typeof error?.code === 'string' ? error.code : error?.message
  console.error(/^[A-Z][A-Z0-9_]{0,79}$/.test(code ?? '') ? code : 'RECOVERY_FAILED')
  console.error(
    'Do not activate an incomplete destination. Keep it for inspection; use a new folder for another attempt.',
  )
  process.exitCode = 1
})
