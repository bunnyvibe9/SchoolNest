import { beforeEach, afterEach, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { openDatabase } from '../src/main/database/database'
import { SetupService } from '../src/main/services/setup.service'
import { AuthService } from '../src/main/services/auth.service'
import { AuditService } from '../src/main/services/audit.service'
import { AuthRepository } from '../src/main/repositories/auth.repository'
import { AuditRepository } from '../src/main/repositories/audit.repository'
import { school } from '../src/main/database/schema/school'
import { appUser } from '../src/main/database/schema/auth'
import { auditListSchema } from '../src/shared/schemas/audit'
import { setupInput } from './fixtures'
let root: string,
  connection: ReturnType<typeof openDatabase>,
  auth: AuthService,
  service: AuditService,
  writer: AuditRepository,
  userId: string,
  schoolId: string
beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'school-audit-'))
  connection = openDatabase(join(root, 'school.db'), resolve('src/main/database/migrations'))
  await new SetupService(connection.db).complete(setupInput)
  auth = new AuthService(new AuthRepository(connection.db))
  const user = await auth.login(1, setupInput.admin)
  userId = user.id
  schoolId = user.schoolId
  service = new AuditService(connection.db, auth)
  writer = new AuditRepository(connection.db)
})
afterEach(() => {
  auth.clear()
  connection.close()
  rmSync(root, { recursive: true, force: true })
})
function list(input: Record<string, unknown> = {}) {
  return service.list(1, auditListSchema.parse(input))
}
it('stamps school ownership, includes system events and never projects or searches payloads', () => {
  writer.append(
    userId,
    'probe.write',
    'student',
    randomUUID(),
    { password: 'TOP_SECRET' },
    { medical: 'PRIVATE', passwordHash: 'hash' },
  )
  writer.append(null, 'backup.request', 'school', schoolId, null, { password: 'TOP_SECRET' })
  const result = list()
  expect(result.total).toBe(3)
  expect(result.items.find((row) => row.action === 'probe.write')?.username).toBe('admin')
  expect(list({ actor: 'system' }).total).toBe(1)
  expect(list({ search: 'TOP_SECRET' }).total).toBe(0)
  expect(JSON.stringify(result)).not.toMatch(/TOP_SECRET|PRIVATE|passwordHash|oldData|newData/)
  expect(Object.keys(result.items[0]!).sort()).toEqual(
    ['action', 'createdAt', 'entityId', 'entityType', 'id', 'userId', 'username'].sort(),
  )
  expect(
    connection.sqlite
      .prepare('SELECT count(*) AS n FROM audit_log WHERE school_id=?')
      .get(schoolId),
  ).toEqual({ n: 3 })
})
it('hides foreign/unresolved events and forbids cross-school or unidentified system writes', () => {
  const foreign = randomUUID(),
    other = randomUUID(),
    now = new Date().toISOString()
  connection.db
    .insert(school)
    .values({ ...setupInput.school, id: foreign, code: 'OTHER', createdAt: now, updatedAt: now })
    .run()
  connection.db
    .insert(appUser)
    .values({
      id: other,
      schoolId: foreign,
      username: 'other',
      passwordHash: 'unusable',
      createdAt: now,
      updatedAt: now,
    })
    .run()
  writer.append(other, 'foreign.write', 'student', randomUUID(), null, null)
  writer.append(null, 'foreign.backup', 'school', foreign, null, null)
  connection.sqlite
    .prepare('INSERT INTO audit_log(id,action,entity_type,entity_id,created_at) VALUES(?,?,?,?,?)')
    .run(randomUUID(), 'unknown', 'unknown', 'unknown', now)
  expect(list().total).toBe(1)
  expect(() => writer.append(userId, 'bad', 'school', foreign, null, null)).toThrow()
  expect(() => writer.append(null, 'bad', 'unknown', randomUUID(), null, null)).toThrow()
  expect(() => writer.append(randomUUID(), 'bad', 'student', randomUUID(), null, null)).toThrow()
})
it('keeps historical ownership and withholds a username after an actor changes school', () => {
  const foreign = randomUUID(),
    now = new Date().toISOString()
  connection.db
    .insert(school)
    .values({ ...setupInput.school, id: foreign, code: 'OTHER', createdAt: now, updatedAt: now })
    .run()
  const actor = randomUUID()
  connection.db
    .insert(appUser)
    .values({
      id: actor,
      schoolId,
      username: 'former',
      passwordHash: 'unusable',
      createdAt: now,
      updatedAt: now,
    })
    .run()
  writer.append(actor, 'historical', 'student', randomUUID(), null, null)
  connection.sqlite
    .prepare('UPDATE app_user SET school_id=?,username=? WHERE id=?')
    .run(foreign, 'FOREIGN_PRIVATE_NAME', actor)
  const row = list({ action: 'historical' }).items[0]!
  expect(row.userId).toBe(actor)
  expect(row.username).toBeNull()
  expect(list({ search: 'FOREIGN_PRIVATE_NAME' }).total).toBe(0)
})
it('filters inclusive Bangkok dates, exact actions, literal searches and stable pages', () => {
  const dates = [
    '2026-06-01T16:59:59.999Z',
    '2026-06-01T17:00:00.000Z',
    '2026-06-02T16:59:59.999Z',
    '2026-06-02T17:00:00.000Z',
  ]
  for (const [index, date] of dates.entries()) {
    const entity = `entry-${index}`
    writer.append(userId, 'probe.%_!', 'student', entity, null, null)
    connection.sqlite
      .prepare('UPDATE audit_log SET created_at=? WHERE entity_id=?')
      .run(date, entity)
  }
  const query = {
    from: '2026-06-02',
    to: '2026-06-02',
    search: '%_!',
    action: 'probe.%_!',
    pageSize: 1,
  }
  const first = list(query),
    second = list({ ...query, page: 2 })
  expect(first.total).toBe(2)
  expect(first.items[0]?.entityId).toBe('entry-2')
  expect(second.items[0]?.entityId).toBe('entry-1')
  expect(list({ ...query, page: 3 }).items).toEqual([])
  expect(list({ action: 'probe.' }).total).toBe(0)
  expect(() => list({ from: '2026-06-03', to: '2026-06-02' })).toThrow()
})
it('rejects missing/assigned grants and renderer-supplied scope', () => {
  expect(() => service.list(99, auditListSchema.parse({}))).toThrow()
  expect(() =>
    service.list(1, { ...auditListSchema.parse({}), schoolId: randomUUID() } as never),
  ).toThrow()
  connection.sqlite
    .prepare("UPDATE role_permission SET scope='assigned' WHERE permission_code='audit.read'")
    .run()
  expect(() => list()).toThrow()
  connection.sqlite.prepare("DELETE FROM role_permission WHERE permission_code='audit.read'").run()
  expect(() => list()).toThrow()
})
it('requires only audit access, not broad student or security access', () => {
  connection.sqlite
    .prepare("DELETE FROM role_permission WHERE permission_code <> 'audit.read'")
    .run()
  expect(() => auth.authorize(1, 'student.read')).toThrow()
  expect(() => auth.authorize(1, 'security.manage')).toThrow()
  expect(list().total).toBe(1)
})
