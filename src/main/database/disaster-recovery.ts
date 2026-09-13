import { z } from 'zod'
import { join, resolve } from 'node:path'
import {
  chmodSync,
  closeSync,
  constants,
  copyFileSync,
  linkSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { fileDigest, restoreFolder, stageRestore } from './restore-stage'
import { syncFile, syncFolder } from './restore-journal'
import { finalizeSnapshot } from './backup'
import { openDatabase } from './database'
import { AuthService } from '../services/auth.service'
import { AuthRepository } from '../repositories/auth.repository'
import { AuditRepository } from '../repositories/audit.repository'
import { passwordWork } from '../utils/password-work'
import { loginSchema, type LoginInput } from '../../shared/schemas/setup'

const digest = z.string().regex(/^[a-f0-9]{64}$/)
const base = z.strictObject({
  version: z.literal(1),
  state: z.literal('incomplete'),
  schoolId: z.uuid(),
  sourceSha256: digest,
})
const ready = base.extend({
  state: z.literal('ready'),
  installedSha256: digest,
  userId: z.uuid(),
  preparedAt: z.iso.datetime(),
  sourceMigrations: z.number().int().positive(),
  migrations: z.number().int().positive(),
})
const reportName = 'disaster-recovery.json'
const fail = (code: string): never => {
  throw Object.assign(new Error(code), { code })
}
function report(root: string, data: unknown) {
  const file = join(root, reportName)
  writeFileSync(file, JSON.stringify(data), { mode: 0o600 })
  syncFile(file)
  syncFolder(root)
}
/** Check the marker before journal replay (requirePrimary=false), then require the primary before SQLite open.
 * A ready report is historical provenance, not a live checksum. */
export function assertDisasterRecoveryReady(root: string, requirePrimary = true) {
  const file = join(root, reportName),
    stat = lstatSync(file, { throwIfNoEntry: false })
  if (!stat) return
  if (!stat.isFile() || stat.size > 4096) fail('DISASTER_RECOVERY_INCOMPLETE')
  let value: unknown
  try {
    value = JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    fail('DISASTER_RECOVERY_INCOMPLETE')
  }
  if (!ready.safeParse(value).success) fail('DISASTER_RECOVERY_INCOMPLETE')
  if (requirePrimary && !lstatSync(join(root, 'school.db'), { throwIfNoEntry: false })?.isFile())
    fail('DISASTER_RECOVERY_INCOMPLETE')
}
function standalone(file: string) {
  if (!lstatSync(file).isFile()) fail('RECOVERY_SOURCE_NOT_REGULAR')
  for (const suffix of ['-wal', '-shm', '-journal'])
    if (lstatSync(file + suffix, { throwIfNoEntry: false })) fail('RECOVERY_SOURCE_HAS_SIDECARS')
  // Do not open/evaluate unknown SQLite schema just to inspect the source's journal mode.
  const fd = openSync(file, 'r'),
    header = Buffer.alloc(20)
  try {
    if (
      readSync(fd, header, 0, 20, 0) !== 20 ||
      header.subarray(0, 16).toString('binary') !== 'SQLite format 3\0' ||
      header[18] !== 1 ||
      header[19] !== 1
    )
      fail('RECOVERY_SOURCE_NOT_STANDALONE')
  } finally {
    closeSync(fd)
  }
}
/** Operator-only, create-new-folder operation. Never accepts an existing/live target or edits the source. */
export async function prepareDisasterRecovery(
  input: {
    source: string
    destination: string
    schoolId: string
    sha256: string
    credentials: LoginInput
  },
  migrations: string,
) {
  const schoolId = z.uuid().parse(input.schoolId).toLowerCase(),
    sha256 = digest.parse(input.sha256.toLowerCase()),
    credentials = loginSchema.parse(input.credentials)
  const source = resolve(input.source),
    root = resolve(input.destination)
  standalone(source)
  if ((await fileDigest(source)) !== sha256) fail('RECOVERY_SOURCE_CHANGED')
  // Atomic ownership claim: even an existing empty directory is refused.
  mkdirSync(root, { mode: 0o700 })
  report(root, base.parse({ version: 1, state: 'incomplete', schoolId, sourceSha256: sha256 }))
  syncFolder(resolve(root, '..'))
  const work = join(root, '.recovery-work'),
    copy = join(work, 'input.db')
  mkdirSync(work, { mode: 0o700 })
  copyFileSync(source, copy, constants.COPYFILE_EXCL)
  chmodSync(copy, 0o600)
  if ((await fileDigest(copy)) !== sha256) fail('RECOVERY_SOURCE_CHANGED')
  const staged = await stageRestore(copy, work, migrations, schoolId)
  const candidate = join(restoreFolder(work, staged.id), 'candidate.db'),
    connection = openDatabase(candidate, migrations)
  const auth = new AuthService(new AuthRepository(connection.db))
  let userId: string
  try {
    await auth.login(1, credentials)
    const { user } = auth.authorize(1, 'backup.restore')
    if (user.schoolId !== schoolId) fail('BACKUP_SCHOOL_MISMATCH')
    userId = user.id
    new AuditRepository(connection.db).append(
      user.id,
      'recovery.prepared',
      'school',
      schoolId,
      null,
      { sourceSha256: sha256 },
    )
  } finally {
    auth.clear()
    await passwordWork.whenIdle()
    connection.close()
  }
  finalizeSnapshot(candidate, schoolId)
  const installedSha256 = await fileDigest(candidate)
  standalone(source)
  if ((await fileDigest(source)) !== sha256) fail('RECOVERY_SOURCE_CHANGED')
  // Exclusive publication, unlike rename which can replace an existing target. Same local filesystem.
  linkSync(candidate, join(root, 'school.db'))
  syncFolder(root)
  rmSync(work, { recursive: true })
  const result = ready.parse({
    version: 1,
    state: 'ready',
    schoolId,
    sourceSha256: sha256,
    installedSha256,
    userId,
    preparedAt: new Date().toISOString(),
    sourceMigrations: staged.sourceMigrations,
    migrations: staged.migrations,
  })
  report(root, result)
  // On error/interruption retain the owned folder; never auto-activate or delete evidence.
  return result
}
