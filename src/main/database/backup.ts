import Database from 'better-sqlite3'
import {
  chmodSync,
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  renameSync,
  rmSync,
} from 'node:fs'
import { dirname, join } from 'node:path'

export function verifySnapshot(filename: string, schoolId?: string) {
  const snapshot = new Database(filename, { readonly: true, fileMustExist: true })
  try {
    if (
      snapshot.pragma('journal_mode', { simple: true }) !== 'delete' ||
      snapshot.pragma('integrity_check', { simple: true }) !== 'ok' ||
      (snapshot.pragma('foreign_key_check') as unknown[]).length
    )
      throw new Error('BACKUP_INTEGRITY_ERROR')
    if (schoolId) {
      const schools = snapshot.prepare('SELECT id FROM school LIMIT 2').all() as { id: string }[]
      if (schools.length !== 1 || schools[0]?.id !== schoolId)
        throw new Error('BACKUP_SCHOOL_MISMATCH')
    }
  } finally {
    snapshot.close()
  }
}

export async function createSnapshot(
  source: Database.Database,
  destination: string,
  beforePublish = () => {},
  schoolId?: string,
) {
  if (existsSync(destination)) throw new Error('BACKUP_DESTINATION_EXISTS')
  const folder = dirname(destination)
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  // A private directory protects the file even before SQLite creates it.
  const staging = mkdtempSync(join(folder, '.backup-pending-'))
  const temporary = join(staging, 'snapshot.db')
  try {
    await source.backup(temporary)
    chmodSync(temporary, 0o600)
    const snapshot = new Database(temporary, { fileMustExist: true })
    try {
      snapshot.pragma('synchronous = FULL')
      snapshot.pragma('journal_mode = DELETE')
    } finally {
      snapshot.close()
    }
    verifySnapshot(temporary, schoolId)
    const fd = openSync(temporary, 'r+')
    try {
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
    beforePublish()
    if (existsSync(destination)) throw new Error('BACKUP_DESTINATION_EXISTS')
    renameSync(temporary, destination)
  } finally {
    rmSync(staging, { recursive: true, force: true })
  }
}
