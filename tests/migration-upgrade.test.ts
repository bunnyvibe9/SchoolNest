import { expect, it } from 'vitest'
import {
  mkdtempSync,
  mkdirSync,
  copyFileSync,
  readFileSync,
  writeFileSync,
  readdirSync,
  rmSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { openDatabase } from '../src/main/database/database'
import { backupBeforeMigration } from '../src/main/database/prepare'
import { school } from '../src/main/database/schema/school'
import { gradingScheme, gradingSchemeItem } from '../src/main/database/schema/grade'
it('upgrades the first released schema without losing school data and backfills grading', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'school-upgrade-')),
    migrations = resolve('src/main/database/migrations'),
    oldMigrations = join(folder, 'old'),
    filename = join(folder, 'school.db')
  mkdirSync(join(oldMigrations, 'meta'), { recursive: true })
  const journal = JSON.parse(readFileSync(join(migrations, 'meta/_journal.json'), 'utf8')) as {
    entries: { tag: string }[]
  }
  journal.entries = journal.entries.slice(0, 1)
  writeFileSync(join(oldMigrations, 'meta/_journal.json'), JSON.stringify(journal))
  copyFileSync(
    join(migrations, `${journal.entries[0]!.tag}.sql`),
    join(oldMigrations, `${journal.entries[0]!.tag}.sql`),
  )
  let database = openDatabase(filename, oldMigrations)
  try {
    const id = randomUUID(),
      now = new Date().toISOString()
    database.db
      .insert(school)
      .values({ id, code: 'LEGACY', nameTh: 'โรงเรียนเดิม', createdAt: now, updatedAt: now })
      .run()
    database.close()
    await backupBeforeMigration(filename, migrations, join(folder, 'backups'))
    expect(readdirSync(join(folder, 'backups'))).toHaveLength(1)
    database = openDatabase(filename, migrations)
    expect(database.db.select().from(school).get()?.nameTh).toBe('โรงเรียนเดิม')
    expect(database.db.select().from(gradingScheme).get()?.schoolId).toBe(id)
    expect(database.db.select().from(gradingSchemeItem).all()).toHaveLength(8)
    expect(database.sqlite.pragma('foreign_key_check')).toEqual([])
    database.close()
    database = openDatabase(filename, migrations)
    expect(database.db.select().from(gradingSchemeItem).all()).toHaveLength(8)
  } finally {
    if (database.sqlite.open) database.close()
    rmSync(folder, { recursive: true, force: true })
  }
})
