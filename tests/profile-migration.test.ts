import { expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { openDatabase } from '../src/main/database/database'
import { SetupService } from '../src/main/services/setup.service'
import { setupInput } from './fixtures'
import { appUser } from '../src/main/database/schema/auth'
import { employee } from '../src/main/database/schema/employee'
import { userProfile } from '../src/main/database/schema/profile'
it('migrates existing employee-only profiles without disabling foreign keys or losing links', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'school-profile-upgrade-')),
    source = resolve('src/main/database/migrations'),
    old = join(directory, 'old'),
    filename = join(directory, 'school.db')
  mkdirSync(join(old, 'meta'), { recursive: true })
  const journal = JSON.parse(readFileSync(join(source, 'meta/_journal.json'), 'utf8')) as {
    entries: { tag: string }[]
  }
  journal.entries = journal.entries.slice(0, 5)
  writeFileSync(join(old, 'meta/_journal.json'), JSON.stringify(journal))
  for (const entry of journal.entries)
    copyFileSync(join(source, `${entry.tag}.sql`), join(old, `${entry.tag}.sql`))
  let db = openDatabase(filename, old)
  // Temporary compatibility for fixture seeding only; remove before the real upgrade.
  db.sqlite.exec('ALTER TABLE audit_log ADD COLUMN school_id TEXT')
  try {
    await new SetupService(db.db).complete(setupInput)
    const account = db.db.select().from(appUser).get()!,
      employeeId = randomUUID(),
      now = new Date().toISOString()
    db.db
      .insert(employee)
      .values({
        id: employeeId,
        schoolId: account.schoolId,
        employeeCode: 'LEGACY',
        firstName: 'ครูเดิม',
        lastName: 'ทดสอบ',
        status: 'active',
        createdAt: now,
        updatedAt: now,
      })
      .run()
    db.sqlite
      .prepare('INSERT INTO user_profile (user_id,employee_id) VALUES (?,?)')
      .run(account.id, employeeId)
    db.sqlite.exec('ALTER TABLE audit_log DROP COLUMN school_id')
    db.close()
    db = openDatabase(filename, source)
    expect(db.db.select().from(userProfile).get()).toEqual({
      userId: account.id,
      employeeId,
      studentId: null,
      guardianId: null,
    })
    expect(db.sqlite.pragma('foreign_keys', { simple: true })).toBe(1)
    expect(db.sqlite.pragma('foreign_key_check')).toEqual([])
    db.close()
    db = openDatabase(filename, source)
    expect(db.db.select().from(userProfile).get()?.employeeId).toBe(employeeId)
  } finally {
    if (db.sqlite.open) db.close()
    rmSync(directory, { recursive: true, force: true })
  }
})
