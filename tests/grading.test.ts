import { beforeEach, afterEach, it, expect } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { openDatabase } from '../src/main/database/database'
import { SetupService } from '../src/main/services/setup.service'
import { AuthService } from '../src/main/services/auth.service'
import { AuthRepository } from '../src/main/repositories/auth.repository'
import { RoleService } from '../src/main/services/role.service'
import { UserService } from '../src/main/services/user.service'
import { school } from '../src/main/database/schema/school'
import { gradingScheme } from '../src/main/database/schema/grade'
import { GradingService } from '../src/main/services/grading.service'
import {
  gradingSaveSchema,
  type GradingSaveInput,
  type GradingDetails,
} from '../src/shared/schemas/grading'
import { setupInput } from './fixtures'
let directory: string,
  connection: ReturnType<typeof openDatabase>,
  auth: AuthService,
  service: GradingService
const query = { page: 1, pageSize: 25, search: '' }
const input: GradingSaveInput = {
  name: 'ผ่าน / ไม่ผ่าน',
  description: 'ทดสอบ',
  active: true,
  ranges: [
    { minScore: '0', maxScore: '50', grade: 'F', gradePoint: '0' },
    { minScore: '50', maxScore: '100', grade: 'P', gradePoint: '1' },
  ],
}
function update(row: GradingDetails): GradingSaveInput {
  return {
    id: row.id,
    expectedUpdatedAt: row.updatedAt,
    name: row.name,
    description: row.description,
    active: row.active,
    ranges: row.ranges,
  }
}
beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'school-grading-'))
  connection = openDatabase(join(directory, 'school.db'), resolve('src/main/database/migrations'))
  await new SetupService(connection.db).complete(setupInput)
  auth = new AuthService(new AuthRepository(connection.db))
  await auth.login(1, setupInput.admin)
  service = new GradingService(connection.db, auth)
})
afterEach(() => {
  connection.close()
  rmSync(directory, { recursive: true, force: true })
})
it('creates, paginates, edits and archives complete schemes with optimistic versions', () => {
  const created = service.save(1, input)
  expect(created.ranges[0]!.minScore).toBe('0.00')
  expect(service.list(1, { ...query, pageSize: 1 }).total).toBe(2)
  const changed = service.save(1, { ...update(created), active: false })
  expect(changed.updatedAt > created.updatedAt).toBe(true)
  expect(service.list(1, { ...query, active: false }).items).toHaveLength(1)
  expect(() => service.save(1, update(created))).toThrow('ข้อมูลถูกเปลี่ยน')
  expect(() => service.save(1, input)).toThrow()
  expect(service.get(1, created.id)).toEqual(changed)
})
it('rejects gaps, overlaps, duplicate labels, malformed decimals and incomplete coverage', () => {
  for (const ranges of [
    [{ minScore: '0', maxScore: '99.99', grade: 'A', gradePoint: '4' }],
    input.ranges.map((r, i) => ({ ...r, minScore: i ? '50.01' : r.minScore })),
    input.ranges.map((r, i) => ({ ...r, minScore: i ? '49.99' : r.minScore })),
    input.ranges.map((r) => ({ ...r, grade: 'A' })),
    input.ranges.map((r) => ({ ...r, gradePoint: '1e2' })),
    input.ranges.map((r) => ({ ...r, gradePoint: '0.001' })),
  ])
    expect(gradingSaveSchema.safeParse({ ...input, ranges }).success).toBe(false)
  expect(() => service.save(1, { ...input, id: randomUUID() })).toThrow()
  expect(service.list(1, query).total).toBe(1)
})
it('rejects assigned-only management and cross-school identifiers', async () => {
  const roles = new RoleService(connection.db, auth)
  roles.save(1, {
    code: 'assigned_academic',
    name: 'Assigned only',
    grants: [{ code: 'academic.manage', scope: 'assigned' }],
  })
  await new UserService(connection.db, auth).create(1, {
    username: 'assigned.editor',
    password: 'assigned editor password',
    email: '',
    roleIds: [roles.list(1).find((r) => r.code === 'assigned_academic')!.id],
  })
  await auth.login(2, { username: 'assigned.editor', password: 'assigned editor password' })
  const current = service.list(1, query).items[0]!
  expect(() => service.list(2, query)).toThrow()
  expect(() => service.get(2, current.id)).toThrow()
  expect(() => service.save(2, input)).toThrow()
  const otherId = randomUUID(),
    id = randomUUID(),
    now = new Date().toISOString()
  connection.db
    .insert(school)
    .values({ ...connection.db.select().from(school).get()!, id: otherId, code: 'OTHER' })
    .run()
  connection.db
    .insert(gradingScheme)
    .values({ id, schoolId: otherId, name: 'Foreign', createdAt: now, updatedAt: now })
    .run()
  expect(service.list(1, query).total).toBe(1)
  expect(() => service.get(1, id)).toThrow('ไม่พบ')
  expect(() => service.save(1, { ...input, id, expectedUpdatedAt: now })).toThrow('ไม่พบ')
})
it('rolls back range replacement and creation if auditing fails, and denies anonymous access', () => {
  const created = service.save(1, input)
  connection.sqlite.exec(
    "CREATE TRIGGER reject_grading_audit BEFORE INSERT ON audit_log BEGIN SELECT RAISE(ABORT,'reject'); END",
  )
  expect(() =>
    service.save(1, {
      ...update(created),
      ranges: created.ranges.map((r) => ({ ...r, gradePoint: '2' })),
    }),
  ).toThrow()
  expect(service.get(1, created.id)).toEqual(created)
  expect(() => service.save(1, { ...input, name: 'rollback' })).toThrow()
  expect(service.list(1, query).total).toBe(2)
  expect(() => service.get(99, created.id)).toThrow()
  expect(() => service.save(99, input)).toThrow()
  expect(() => service.get(1, randomUUID())).toThrow('ไม่พบ')
})
