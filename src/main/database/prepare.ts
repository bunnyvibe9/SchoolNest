import Database from 'better-sqlite3'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { existsSync, mkdirSync, renameSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

export async function backupBeforeMigration(
  filename: string,
  migrationsFolder: string,
  backupFolder: string,
) {
  if (!existsSync(filename)) return
  const source = new Database(filename, { readonly: true, fileMustExist: true })
  let temporary: string | undefined
  try {
    const hasJournal = source
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = '__drizzle_migrations'",
      )
      .get()
    const last = hasJournal
      ? (source
          .prepare('SELECT created_at FROM __drizzle_migrations ORDER BY created_at DESC LIMIT 1')
          .get() as { created_at: number } | undefined)
      : undefined
    const migrations = readMigrationFiles({ migrationsFolder })
    const latest = migrations.at(-1)?.folderMillis ?? 0
    if ((last?.created_at ?? 0) > latest) throw new Error('DATABASE_NEWER_THAN_APPLICATION')
    if ((last?.created_at ?? 0) === latest) return
    mkdirSync(backupFolder, { recursive: true })
    const destination = join(backupFolder, `pre-migration-${Date.now()}-${randomUUID()}.db`)
    temporary = `${destination}.tmp`
    await source.backup(temporary)
    const backup = new Database(temporary, { readonly: true })
    try {
      if (backup.pragma('integrity_check', { simple: true }) !== 'ok')
        throw new Error('BACKUP_INTEGRITY_ERROR')
    } finally {
      backup.close()
    }
    renameSync(temporary, destination)
    temporary = undefined
  } finally {
    source.close()
    if (temporary && existsSync(temporary)) unlinkSync(temporary)
  }
}
