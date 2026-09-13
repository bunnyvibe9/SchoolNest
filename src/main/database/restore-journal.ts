import { z } from 'zod'
import {
  closeSync,
  existsSync,
  fsyncSync,
  lstatSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { fileDigest, restoreFolder, type StagedRestore } from './restore-stage'
import { verifySnapshot } from './backup'

const digest = z.string().regex(/^[a-f0-9]{64}$/)
const journalSchema = z.strictObject({
  version: z.literal(1),
  phase: z.enum(['prepared', 'complete', 'aborted']),
  id: z.uuid(),
  schoolId: z.uuid(),
  original: digest,
  candidate: digest,
  safety: digest,
})
type Journal = z.infer<typeof journalSchema>
function reject(code: string): never {
  throw Object.assign(new Error(code), { code })
}
export function syncFile(path: string) {
  const fd = openSync(path, 'r+')
  try {
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
}
export function syncFolder(path: string) {
  // Node cannot fsync directory handles on Windows; installed-Windows recovery remains a gate.
  if (process.platform === 'win32') return
  const fd = openSync(path, 'r')
  try {
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
}
function noSidecars(path: string) {
  if (['-wal', '-shm', '-journal'].some((suffix) => existsSync(path + suffix)))
    reject('RESTORE_DATABASE_NOT_CLOSED')
}
export function readRestoreJournal(root: string): Journal | undefined {
  const file = join(root, 'restore-journal.json')
  if (!existsSync(file)) return
  if (!lstatSync(file).isFile() || lstatSync(file).size > 4096) reject('RESTORE_JOURNAL_INVALID')
  return journalSchema.parse(JSON.parse(readFileSync(file, 'utf8')))
}
function writeJournal(root: string, journal: Journal) {
  const file = join(root, 'restore-journal.json'),
    temporary = join(root, `.restore-journal-${randomUUID()}.tmp`)
  try {
    writeFileSync(temporary, JSON.stringify(journalSchema.parse(journal)), {
      mode: 0o600,
      flag: 'wx',
    })
    syncFile(temporary)
    renameSync(temporary, file)
    syncFile(file)
    syncFolder(root)
  } finally {
    rmSync(temporary, { force: true })
  }
}
async function hashIfPresent(path: string) {
  if (!existsSync(path)) return
  if (!lstatSync(path).isFile()) reject('RESTORE_FILE_INVALID')
  return fileDigest(path)
}

/** Requires a stopped/drained app, closed SQLite, and a verified safety.db in the staging folder. */
export async function recordRestoreIntent(root: string, staged: StagedRestore) {
  if (readRestoreJournal(root)?.phase === 'prepared') reject('RESTORE_ALREADY_PENDING')
  const folder = restoreFolder(root, staged.id),
    primary = join(root, 'school.db'),
    candidate = join(folder, 'candidate.db'),
    safety = join(folder, 'safety.db')
  for (const path of [primary, candidate, safety]) noSidecars(path)
  if (existsSync(join(folder, 'previous.db')) || existsSync(join(folder, 'rejected.db')))
    reject('RESTORE_STAGE_ALREADY_USED')
  if ((await hashIfPresent(candidate)) !== staged.digest) reject('RESTORE_CANDIDATE_CHANGED')
  verifySnapshot(candidate, staged.schoolId)
  verifySnapshot(safety, staged.schoolId)
  for (const path of [primary, candidate, safety]) syncFile(path)
  const original = await hashIfPresent(primary),
    safetyHash = await hashIfPresent(safety)
  if (!original || !safetyHash) reject('RESTORE_FILE_MISSING')
  if (original === staged.digest) reject('RESTORE_IDENTICAL')
  for (const path of [primary, candidate, safety]) noSidecars(path)
  writeJournal(root, {
    version: 1,
    phase: 'prepared',
    id: staged.id,
    schoolId: staged.schoolId,
    original,
    candidate: staged.digest,
    safety: safetyHash,
  })
}

/** Run before opening SQLite. Unknown layouts fail closed; no existing database is overwritten. */
export async function recoverOfflineRestore(
  root: string,
): Promise<'none' | 'complete' | 'aborted'> {
  const journal = readRestoreJournal(root)
  if (!journal) return 'none'
  // Keep a durable terminal record: a later normal WAL write must never trigger an old rollback.
  if (journal.phase !== 'prepared') {
    const primary = join(root, 'school.db')
    if (!existsSync(primary) || !lstatSync(primary).isFile())
      reject('RESTORE_CURRENT_DATABASE_MISSING')
    return journal.phase
  }
  const folder = restoreFolder(root, journal.id),
    primary = join(root, 'school.db'),
    previous = join(folder, 'previous.db'),
    candidate = join(folder, 'candidate.db'),
    safety = join(folder, 'safety.db'),
    rejected = join(folder, 'rejected.db')
  for (const path of [primary, previous, candidate, safety]) noSidecars(path)
  let mainHash = await hashIfPresent(primary),
    oldHash = await hashIfPresent(previous)
  if (
    (mainHash && mainHash !== journal.original && mainHash !== journal.candidate) ||
    (oldHash && oldHash !== journal.original) ||
    (mainHash === journal.original && oldHash) ||
    (!mainHash && !oldHash)
  )
    reject('RESTORE_STATE_CONFLICT')
  const installed = mainHash === journal.candidate
  if (installed && !oldHash) reject('RESTORE_STATE_CONFLICT')
  let healthy = false
  try {
    const target = installed ? primary : candidate
    healthy =
      (await hashIfPresent(target)) === journal.candidate &&
      (await hashIfPresent(safety)) === journal.safety
    if (healthy) {
      verifySnapshot(target, journal.schoolId)
      verifySnapshot(safety, journal.schoolId)
    }
  } catch {
    healthy = false
  }
  if (!healthy) {
    if (installed) {
      if (existsSync(rejected)) reject('RESTORE_STATE_CONFLICT')
      renameSync(primary, rejected)
      mainHash = undefined
    }
    if (!mainHash && oldHash) {
      renameSync(previous, primary)
      syncFolder(folder)
      syncFolder(root)
    }
    writeJournal(root, { ...journal, phase: 'aborted' })
    return 'aborted'
  }
  if (!installed) {
    if (mainHash === journal.original) {
      renameSync(primary, previous)
      oldHash = journal.original
      syncFolder(root)
      syncFolder(folder)
    }
    if (oldHash !== journal.original || existsSync(primary)) reject('RESTORE_STATE_CONFLICT')
    renameSync(candidate, primary)
    syncFolder(folder)
    syncFolder(root)
  }
  verifySnapshot(primary, journal.schoolId)
  writeJournal(root, { ...journal, phase: 'complete' })
  return 'complete'
}
