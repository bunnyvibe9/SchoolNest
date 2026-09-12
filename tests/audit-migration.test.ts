import { expect, it } from 'vitest'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { openDatabase } from '../src/main/database/database'
import { SetupService } from '../src/main/services/setup.service'
import { setupInput } from './fixtures'
it('backfills genuine legacy events conservatively without parsing or altering their payloads', async () => {
  const root = mkdtempSync(join(tmpdir(), 'audit-upgrade-')),
    source = resolve('src/main/database/migrations'),
    old = join(root, 'old'),
    path = join(root, 'school.db')
  mkdirSync(join(old, 'meta'), { recursive: true })
  const journal = JSON.parse(readFileSync(join(source, 'meta/_journal.json'), 'utf8')) as {
    entries: { tag: string }[]
  }
  journal.entries = journal.entries.filter((row) => row.tag < '0016')
  writeFileSync(join(old, 'meta/_journal.json'), JSON.stringify(journal))
  for (const row of journal.entries)
    copyFileSync(join(source, `${row.tag}.sql`), join(old, `${row.tag}.sql`))
  let connection = openDatabase(path, old)
  try {
    connection.sqlite.exec('ALTER TABLE audit_log ADD COLUMN school_id TEXT')
    await new SetupService(connection.db).complete(setupInput)
    connection.sqlite.exec('ALTER TABLE audit_log DROP COLUMN school_id')
    const actor = connection.sqlite.prepare('SELECT id,school_id FROM app_user').get() as {
      id: string
      school_id: string
    }
    const insert = connection.sqlite.prepare(
      'INSERT INTO audit_log(id,user_id,action,entity_type,entity_id,old_data,new_data,created_at) VALUES(?,?,?,?,?,?,?,?)',
    )
    const user = randomUUID(),
      system = randomUUID(),
      unknown = randomUUID(),
      mismatch = randomUUID()
    const payload = '{invalid json containing a secret'
    insert.run(
      user,
      actor.id,
      'legacy.user',
      'export',
      randomUUID(),
      payload,
      payload,
      '2026-01-01T00:00:00.000Z',
    )
    insert.run(
      system,
      null,
      'legacy.system',
      'school',
      actor.school_id,
      null,
      payload,
      '2026-01-01T00:00:00.000Z',
    )
    insert.run(
      unknown,
      null,
      'legacy.unknown',
      'unknown',
      randomUUID(),
      null,
      null,
      '2026-01-01T00:00:00.000Z',
    )
    const foreign = randomUUID()
    connection.sqlite
      .prepare('INSERT INTO school (id,code,name_th,created_at,updated_at) VALUES (?,?,?,?,?)')
      .run(
        foreign,
        'FOREIGN',
        'โรงเรียนอื่น',
        '2026-01-01T00:00:00.000Z',
        '2026-01-01T00:00:00.000Z',
      )
    insert.run(
      mismatch,
      actor.id,
      'legacy.mismatch',
      'school',
      foreign,
      null,
      null,
      '2026-01-01T00:00:00.000Z',
    )
    connection.close()
    connection = openDatabase(path, source)
    const rows = connection.sqlite
      .prepare(
        'SELECT id,school_id,old_data,new_data FROM audit_log WHERE action LIKE ? ORDER BY id',
      )
      .all('legacy.%') as {
      id: string
      school_id: string | null
      old_data: string | null
      new_data: string | null
    }[]
    expect(rows).toHaveLength(4)
    expect(rows.find((r) => r.id === user)).toMatchObject({
      school_id: actor.school_id,
      old_data: payload,
      new_data: payload,
    })
    expect(rows.find((r) => r.id === system)?.school_id).toBe(actor.school_id)
    expect(rows.find((r) => r.id === unknown)?.school_id).toBeNull()
    expect(rows.find((r) => r.id === mismatch)?.school_id).toBeNull()
    expect(connection.sqlite.pragma('foreign_key_check')).toEqual([])
    connection.close()
    connection = openDatabase(path, source)
    expect(connection.sqlite.prepare('SELECT count(*) AS n FROM audit_log').get()).toEqual({ n: 5 })
  } finally {
    if (connection.sqlite.open) connection.close()
    rmSync(root, { recursive: true, force: true })
  }
})
