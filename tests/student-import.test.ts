import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
vi.mock('electron', () => ({ dialog: { showOpenDialog: vi.fn(), showSaveDialog: vi.fn() } }))
import { dialog, type BrowserWindow } from 'electron'
import { openDatabase } from '../src/main/database/database'
import { SetupService } from '../src/main/services/setup.service'
import { AuthService } from '../src/main/services/auth.service'
import { AuthRepository } from '../src/main/repositories/auth.repository'
import { AuditRepository } from '../src/main/repositories/audit.repository'
import { StudentImportService } from '../src/main/services/student-import.service'
import { StudentService } from '../src/main/services/student.service'
import { RoleService } from '../src/main/services/role.service'
import { UserService } from '../src/main/services/user.service'
import { registerStudentImportIpc } from '../src/main/ipc/student-import.ipc'
import type { IpcRegistrar } from '../src/main/ipc/register'
import { school } from '../src/main/database/schema/school'
import { student } from '../src/main/database/schema/student'
import { setupInput, billingStudent } from './fixtures'
import type { Scope } from '../src/shared/permissions'
let folder: string,
  connection: ReturnType<typeof openDatabase>,
  auth: AuthService,
  service: StudentImportService
let run: Record<string, (raw?: unknown, sender?: number) => Promise<unknown>>
const record = { studentCode: '00123', firstName: 'นักเรียน', lastName: 'นำเข้า' }
const stage = (records: Record<string, string>[] = [record]) =>
  service.stage(1, service.begin(1), 'students.csv', records)
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-06-15T05:00:00Z'))
  folder = mkdtempSync(join(tmpdir(), 'school-import-'))
  connection = openDatabase(join(folder, 'school.db'), resolve('src/main/database/migrations'))
  await new SetupService(connection.db).complete(setupInput)
  auth = new AuthService(new AuthRepository(connection.db))
  await auth.login(1, setupInput.admin)
  service = new StudentImportService(connection.db, auth)
  run = {}
  const handle: IpcRegistrar = (channel, schema, operation) => {
    run[channel] = async (raw, sender = 1) => operation(schema.parse(raw), sender)
  }
  registerStudentImportIpc(
    handle,
    {
      isDestroyed: () => false,
      webContents: { isDestroyed: () => false },
    } as unknown as BrowserWindow,
    service,
  )
  vi.mocked(dialog.showOpenDialog).mockResolvedValue({ canceled: true, filePaths: [] })
})
afterEach(() => {
  service.clear()
  connection.sqlite.close()
  rmSync(folder, { recursive: true, force: true })
  vi.restoreAllMocks()
  vi.clearAllMocks()
  vi.useRealTimers()
})
it('previews without writes, imports atomically with audit and blocks token replay across restart', async () => {
  const preview = stage()
  expect(preview).toMatchObject({ total: 1, invalidRows: 0 })
  expect(connection.db.select().from(student).all()).toHaveLength(0)
  expect(service.page(1, { token: preview.token }).items[0]?.values).toMatchObject({
    studentCode: '00123',
    active: 'true',
    gender: 'unspecified',
  })
  expect(service.commit(1, { token: preview.token })).toEqual({ count: 1 })
  expect(() => service.commit(1, { token: preview.token })).toThrow('ถูกใช้')
  connection.sqlite.close()
  connection = openDatabase(join(folder, 'school.db'), resolve('src/main/database/migrations'))
  expect(connection.db.select().from(student).get()).toMatchObject({
    studentCode: '00123',
    firstName: 'นักเรียน',
    birthDate: null,
    active: true,
  })
  expect(
    connection.sqlite
      .prepare("SELECT action FROM audit_log WHERE action IN ('student.create','student.import')")
      .all(),
  ).toHaveLength(2)
})
it('reports all duplicate, formula, invalid date and field errors and writes no partial subset', () => {
  const preview = stage([
    record,
    { ...record },
    { ...record, studentCode: 'X', firstName: '=1+1' },
    { ...record, studentCode: 'Y', birthDate: '2027-01-01' },
    { ...record, studentCode: 'Z', active: 'yes' },
  ])
  expect(preview.invalidRows).toBe(5)
  expect(service.page(1, { token: preview.token, errorsOnly: true }).items).toHaveLength(5)
  expect(() => service.commit(1, { token: preview.token })).toThrow('ข้อผิดพลาด')
  expect(connection.db.select().from(student).all()).toHaveLength(0)
})
it('rechecks existing/archived codes at commit and isolates foreign-school codes', () => {
  const foreign = randomUUID(),
    now = new Date().toISOString()
  connection.db
    .insert(school)
    .values({ id: foreign, code: 'FOREIGN', nameTh: 'Foreign', createdAt: now, updatedAt: now })
    .run()
  connection.db
    .insert(student)
    .values({
      ...billingStudent,
      id: randomUUID(),
      schoolId: foreign,
      studentCode: record.studentCode,
      createdAt: now,
      updatedAt: now,
    })
    .run()
  const preview = stage()
  expect(preview.invalidRows).toBe(0)
  new StudentService(connection.db, auth).save(1, {
    data: { ...billingStudent, studentCode: record.studentCode, active: false },
    guardians: [],
  })
  expect(() => service.commit(1, { token: preview.token })).toThrow('ข้อมูลหรือสิทธิ์เปลี่ยน')
  expect(stage().invalidRows).toBe(1)
  expect(connection.db.select().from(student).all()).toHaveLength(2)
})
it('rolls back every student and audit on a late import-audit failure and permits a safe retry', () => {
  const preview = stage([record, { ...record, studentCode: '00124' }])
  const original = AuditRepository.prototype.append
  const spy = vi.spyOn(AuditRepository.prototype, 'append').mockImplementation(function (
    this: AuditRepository,
    ...args
  ) {
    if (args[1] === 'student.import') throw new Error('audit failure')
    return original.apply(this, args)
  })
  expect(() => service.commit(1, { token: preview.token })).toThrow('audit failure')
  expect(connection.db.select().from(student).all()).toHaveLength(0)
  expect(
    connection.sqlite.prepare("SELECT action FROM audit_log WHERE action LIKE 'student.%'").all(),
  ).toHaveLength(0)
  spy.mockRestore()
  expect(service.commit(1, { token: preview.token })).toEqual({ count: 2 })
})
it('bounds preview pages and invalidates expired, discarded and superseded tickets', () => {
  const preview = stage(
    Array.from({ length: 26 }, (_, n) => ({ ...record, studentCode: String(n) })),
  )
  expect(service.page(1, { token: preview.token }).items).toHaveLength(25)
  expect(service.page(1, { token: preview.token, page: 2 }).items).toHaveLength(1)
  expect(() => service.page(99, { token: preview.token })).toThrow()
  vi.setSystemTime(new Date('2026-06-15T05:16:00Z'))
  expect(() => service.commit(1, { token: preview.token })).toThrow('หมดอายุ')
  const ticket = service.begin(1)
  service.clear()
  expect(() => service.stage(1, ticket, 'x.csv', [record])).toThrow('เปลี่ยน')
  const next = stage()
  service.discard(1, { token: next.token })
  expect(() => service.page(1, { token: next.token })).toThrow('หมดอายุ')
})
it('uses only Main-selected files, handles cancel/busy and rejects logout during selection', async () => {
  await expect(run['student-import:open']!({ path: '/not/allowed' })).rejects.toThrow()
  expect(dialog.showOpenDialog).not.toHaveBeenCalled()
  expect(await run['student-import:open']!()).toBeNull()
  const file = join(folder, 'students.csv')
  writeFileSync(file, 'studentCode,firstName,lastName\n00123,ไทย,ทดสอบ')
  vi.mocked(dialog.showOpenDialog).mockImplementationOnce(async () => {
    await expect(run['student-import:open']!()).rejects.toThrow('กำลัง')
    return { canceled: false, filePaths: [file] }
  })
  expect(await run['student-import:open']!()).toMatchObject({ total: 1, invalidRows: 0 })
  vi.mocked(dialog.showOpenDialog).mockImplementationOnce(async () => {
    auth.logout(1)
    service.clear()
    return { canceled: false, filePaths: [file] }
  })
  await expect(run['student-import:open']!()).rejects.toThrow('เข้าสู่ระบบ')
  expect(connection.db.select().from(student).all()).toHaveLength(0)
})
it.each([
  { read: 'school', write: undefined },
  { read: undefined, write: 'school' },
  { read: 'assigned', write: 'school' },
  { read: 'school', write: 'assigned' },
] as { read?: Scope; write?: Scope }[])(
  'denies missing or assigned import/create grants $read/$write before dialogs',
  async (scopes) => {
    const roles = new RoleService(connection.db, auth)
    roles.save(1, {
      code: 'import_test',
      name: 'Import test',
      grants: [
        ...(scopes.read ? [{ code: 'student.import' as const, scope: scopes.read }] : []),
        ...(scopes.write ? [{ code: 'student.create' as const, scope: scopes.write }] : []),
      ],
    })
    await new UserService(connection.db, auth).create(1, {
      username: 'import.test',
      password: 'import test password',
      email: '',
      roleIds: [roles.list(1).find((r) => r.code === 'import_test')!.id],
    })
    await auth.login(2, { username: 'import.test', password: 'import test password' })
    await expect(run['student-import:open']!(undefined, 2)).rejects.toThrow()
    expect(dialog.showOpenDialog).not.toHaveBeenCalled()
  },
)
it('binds preview to its creator and requires delete permission for inactive imports', async () => {
  const roles = new RoleService(connection.db, auth)
  roles.save(1, {
    code: 'importer',
    name: 'Importer',
    grants: [
      { code: 'student.import', scope: 'school' },
      { code: 'student.create', scope: 'school' },
    ],
  })
  await new UserService(connection.db, auth).create(1, {
    username: 'importer',
    password: 'import test password',
    email: '',
    roleIds: [roles.list(1).find((r) => r.code === 'importer')!.id],
  })
  await auth.login(2, { username: 'importer', password: 'import test password' })
  const original = stage()
  expect(() => service.page(2, { token: original.token })).toThrow('เปลี่ยน')
  const preview = service.stage(2, service.begin(2), 'inactive.csv', [
    { ...record, active: 'false' },
  ])
  expect(preview.invalidRows).toBe(1)
  const page = service.page(2, { token: preview.token })
  expect(page.items[0]?.errors.join()).toContain('ปิดใช้งาน')
  page.items[0]!.values.active = 'true'
  page.items[0]!.errors.length = 0
  expect(() => service.commit(2, { token: preview.token })).toThrow('ข้อผิดพลาด')
  expect(() => service.commit(2, { token: preview.token, data: record })).toThrow()
  const valid = service.stage(2, service.begin(2), 'active.csv', [record])
  expect(service.commit(2, { token: valid.token })).toEqual({ count: 1 })
})
