import { expect, it } from 'vitest'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import Database from 'better-sqlite3'
import { openDatabase } from '../src/main/database/database'
import { backupBeforeMigration } from '../src/main/database/prepare'
import { SetupService } from '../src/main/services/setup.service'
import { setupInput } from './fixtures'

it('backs up live WAL data before migrations and refuses newer databases', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'school-migration-'))
  const filename = join(folder, 'school.db'),
    migrations = resolve('src/main/database/migrations'),
    backups = join(folder, 'backups')
  const connection = openDatabase(filename, migrations)
  try {
    await new SetupService(connection.db).complete(setupInput)
    connection.sqlite.prepare('UPDATE __drizzle_migrations SET created_at = 0').run()
    await backupBeforeMigration(filename, migrations, backups)
    const files = readdirSync(backups)
    expect(files).toHaveLength(1)
    const backup = new Database(join(backups, files[0]!), { readonly: true })
    try {
      expect(backup.prepare('SELECT name_th FROM school').get()).toEqual({
        name_th: setupInput.school.nameTh,
      })
      expect(backup.pragma('integrity_check', { simple: true })).toBe('ok')
    } finally {
      backup.close()
    }
    connection.sqlite
      .prepare('UPDATE __drizzle_migrations SET created_at = ?')
      .run(Date.now() + 100000000000)
    await expect(backupBeforeMigration(filename, migrations, backups)).rejects.toThrow(
      'DATABASE_NEWER_THAN_APPLICATION',
    )
    expect(readdirSync(backups)).toHaveLength(1)
  } finally {
    connection.close()
    rmSync(folder, { recursive: true, force: true })
  }
})
