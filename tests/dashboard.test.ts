import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { openDatabase } from '../src/main/database/database'
import { SetupService } from '../src/main/services/setup.service'
import { AuthService } from '../src/main/services/auth.service'
import { AuthRepository } from '../src/main/repositories/auth.repository'
import { DashboardService } from '../src/main/services/dashboard.service'
import { RoleService } from '../src/main/services/role.service'
import { UserService } from '../src/main/services/user.service'
import { StudentService } from '../src/main/services/student.service'
import { setupInput, billingStudent } from './fixtures'
import type { PermissionCode, Scope } from '../src/shared/permissions'
let folder: string,
  connection: ReturnType<typeof openDatabase>,
  auth: AuthService,
  service: DashboardService
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-06-15T17:00:00Z'))
  folder = mkdtempSync(join(tmpdir(), 'school-dashboard-'))
  connection = openDatabase(join(folder, 'school.db'), resolve('src/main/database/migrations'))
  await new SetupService(connection.db).complete(setupInput)
  auth = new AuthService(new AuthRepository(connection.db))
  await auth.login(1, setupInput.admin)
  service = new DashboardService(connection.db, auth)
})
afterEach(() => {
  vi.useRealTimers()
  connection.close()
  rmSync(folder, { recursive: true, force: true })
})
it('returns zero-valued permitted sections and uses the Bangkok business date', () => {
  expect(service.summary(1)).toMatchObject({
    date: '2026-06-16',
    generatedAt: '2026-06-15T17:00:00.000Z',
    students: { active: 0, enrolled: 0 },
    attendance: { draft: 0, saved: 0, present: 0, absent: 0, late: 0, excused: 0, unmarked: 0 },
    grades: { courses: 0, finalized: 0, pending: 0 },
    finance: { invoiceCount: 0, billed: '0.00', paid: '0.00', balance: '0.00' },
  })
  expect(() => service.summary(99)).toThrow('เข้าสู่ระบบ')
})
const cases: {
  name: string
  grants: { code: PermissionCode; scope: Scope }[]
  denied?: boolean
  finance?: boolean
}[] = [
  { name: 'dashboard only', grants: [{ code: 'dashboard.read', scope: 'school' }] },
  {
    name: 'assigned dashboard',
    grants: [
      { code: 'dashboard.read', scope: 'assigned' },
      { code: 'student.read', scope: 'school' },
    ],
    denied: true,
  },
  {
    name: 'assigned domains',
    grants: [
      { code: 'dashboard.read', scope: 'school' },
      ...(['student.read', 'attendance.read', 'grade.read', 'billing.read'] as const).map(
        (code) => ({ code, scope: 'assigned' as const }),
      ),
    ],
  },
  {
    name: 'finance only',
    grants: [
      { code: 'dashboard.read', scope: 'school' },
      { code: 'billing.read', scope: 'school' },
    ],
    finance: true,
  },
  { name: 'no dashboard', grants: [{ code: 'student.read', scope: 'school' }], denied: true },
]
it.each(cases)('independently gates dashboard and domain scopes: $name', async (item) => {
  new StudentService(connection.db, auth).save(1, { data: billingStudent, guardians: [] })
  const roles = new RoleService(connection.db, auth)
  roles.save(1, { code: 'dashboard_test', name: item.name, grants: item.grants })
  await new UserService(connection.db, auth).create(1, {
    username: 'dash.test',
    password: 'dashboard test password',
    email: '',
    roleIds: [roles.list(1).find((r) => r.code === 'dashboard_test')!.id],
  })
  await auth.login(2, { username: 'dash.test', password: 'dashboard test password' })
  if (item.denied) expect(() => service.summary(2)).toThrow('ไม่มีสิทธิ์')
  else
    expect(service.summary(2)).toEqual({
      date: '2026-06-16',
      generatedAt: '2026-06-15T17:00:00.000Z',
      ...(item.finance ? { finance: service.summary(1).finance } : {}),
    })
  expect(service.summary(1).students).toEqual({ active: 1, enrolled: 0 })
})
