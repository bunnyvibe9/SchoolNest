import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import {
  mkdtempSync,
  rmSync,
  readFileSync,
  writeFileSync,
  existsSync,
  readdirSync,
  mkdirSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import ExcelJS from 'exceljs'
vi.mock('electron', () => ({ dialog: { showSaveDialog: vi.fn() } }))
import { dialog, type BrowserWindow } from 'electron'
import { openDatabase } from '../src/main/database/database'
import { SetupService } from '../src/main/services/setup.service'
import { AuthService } from '../src/main/services/auth.service'
import { AuthRepository } from '../src/main/repositories/auth.repository'
import { StudentService } from '../src/main/services/student.service'
import { ExportService } from '../src/main/services/export.service'
import { encodeExport, publishExport, spreadsheetText } from '../src/main/services/export-file'
import { registerExportIpc } from '../src/main/ipc/export.ipc'
import type { IpcRegistrar } from '../src/main/ipc/register'
import { exportSchema, type ExportInput } from '../src/shared/schemas/export'
import { RoleService } from '../src/main/services/role.service'
import { UserService } from '../src/main/services/user.service'
import type { Scope } from '../src/shared/permissions'
import { setupInput, billingStudent } from './fixtures'
let folder: string,
  connection: ReturnType<typeof openDatabase>,
  auth: AuthService,
  service: ExportService,
  run: (raw: unknown, sender: number) => Promise<unknown>,
  studentId: string,
  destroyed: boolean
const input: ExportInput = { kind: 'students', format: 'csv', search: '', includeHistory: false }
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-06-15T05:00:00Z'))
  folder = mkdtempSync(join(tmpdir(), 'school-export-'))
  connection = openDatabase(join(folder, 'school.db'), resolve('src/main/database/migrations'))
  await new SetupService(connection.db).complete(setupInput)
  auth = new AuthService(new AuthRepository(connection.db))
  await auth.login(1, setupInput.admin)
  studentId = new StudentService(connection.db, auth).save(1, {
    data: { ...billingStudent, studentCode: '00123' },
    guardians: [],
  }).id
  service = new ExportService(connection.db, auth)
  destroyed = false
  const handle: IpcRegistrar = (_channel, schema, operation) => {
    run = async (raw, sender) => operation(schema.parse(raw), sender)
  }
  registerExportIpc(
    handle,
    {
      isDestroyed: () => destroyed,
      webContents: { isDestroyed: () => false },
    } as unknown as BrowserWindow,
    service,
  )
  vi.mocked(dialog.showSaveDialog).mockResolvedValue({
    canceled: false,
    filePath: join(folder, 'students.csv'),
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.clearAllMocks()
  vi.useRealTimers()
  connection.close()
  rmSync(folder, { recursive: true, force: true })
})
it('writes safe UTF-8 CSV and typed-text XLSX without losing identifiers, money, zero or null', async () => {
  const table = {
    columns: ['code', 'value'],
    rows: [
      ['00123', '=1+1'],
      ['ไทย, "ชื่อ"', 'line1\nline2'],
      ['9007199254740993', null],
      ['2026-06-15', '999999999.99'],
      ['zero', 0],
      ['false', false],
    ],
  }
  const csv = await encodeExport(table, 'csv')
  expect(csv.toString().startsWith('\ufeff"code","value"\r\n')).toBe(true)
  expect(csv.toString()).toContain('"00123","\'=1+1"')
  expect(csv.toString()).toContain('"ไทย, ""ชื่อ""","line1\nline2"')
  expect(csv.toString()).toContain('"zero","0"')
  const xlsx = await encodeExport(table, 'xlsx'),
    file = join(folder, 'test.xlsx')
  publishExport(file, xlsx)
  const book = new ExcelJS.Workbook()
  await book.xlsx.readFile(file)
  const sheet = book.worksheets[0]!
  expect(sheet.getCell('A2').value).toBe('00123')
  expect(sheet.getCell('A2').type).toBe(ExcelJS.ValueType.String)
  expect(sheet.getCell('B2').value).toBe("'=1+1")
  expect(sheet.getCell('A4').value).toBe('9007199254740993')
  expect(sheet.getCell('B4').text).toBe('')
  expect(sheet.getCell('B5').value).toBe('999999999.99')
  expect(sheet.getCell('B6').value).toBe('0')
  expect(sheet.getCell('B7').value).toBe('false')
  for (const value of ['=1', '+cmd', '-1', '@SUM(A1)', ' \t=cmd', '\r@x', '\ntext'])
    expect(spreadsheetText(value).startsWith("'")).toBe(true)
  expect(() => spreadsheetText('a\u0000b')).toThrow()
  expect(() => spreadsheetText('x'.repeat(32768))).toThrow()
  await expect(
    encodeExport({ columns: ['x'], rows: Array.from({ length: 10001 }, () => ['x']) }, 'csv'),
  ).rejects.toThrow('10,000')
  await expect(
    encodeExport(
      { columns: ['x'], rows: Array.from({ length: 641 }, () => ['x'.repeat(32767)]) },
      'xlsx',
    ),
  ).rejects.toThrow('20 MB')
})
it('validates before opening a dialog, handles cancellation and busy requests, then publishes an audited real file', async () => {
  await expect(run(input, 99)).rejects.toThrow()
  await expect(run({ ...input, filePath: '/tmp/forbidden' }, 1)).rejects.toThrow()
  expect(dialog.showSaveDialog).not.toHaveBeenCalled()
  let release!: (value: Electron.SaveDialogReturnValue) => void
  vi.mocked(dialog.showSaveDialog).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = resolve
      }),
  )
  const pending = run(input, 1)
  await expect(run(input, 1)).rejects.toThrow('กำลังส่งออก')
  release({ canceled: true, filePath: '' })
  expect(await pending).toEqual({ cancelled: true })
  expect(await run(input, 1)).toEqual({ cancelled: false, rows: 1, fileName: 'students.csv' })
  expect(readFileSync(join(folder, 'students.csv'), 'utf8')).toContain('"00123"')
  expect(
    connection.sqlite.prepare("SELECT action FROM audit_log WHERE action='export.request'").all(),
  ).toHaveLength(1)
  expect(readdirSync(folder).filter((f) => f.startsWith('.school-export'))).toEqual([])
})
it('retains existing files on audit/extension/write failure and rejects stale data or revoked sessions', async () => {
  const file = join(folder, 'students.csv')
  writeFileSync(file, 'original')
  connection.sqlite.exec(
    "CREATE TRIGGER reject_export BEFORE INSERT ON audit_log WHEN NEW.action='export.request' BEGIN SELECT RAISE(ABORT,'reject'); END",
  )
  await expect(run(input, 1)).rejects.toThrow()
  expect(readFileSync(file, 'utf8')).toBe('original')
  connection.sqlite.exec('DROP TRIGGER reject_export')
  vi.mocked(dialog.showSaveDialog).mockResolvedValueOnce({
    canceled: false,
    filePath: join(folder, 'school.db'),
  })
  await expect(run(input, 1)).rejects.toThrow('นามสกุล')
  const original = service.prepare.bind(service)
  let calls = 0
  const spy = vi.spyOn(service, 'prepare').mockImplementation((sender, raw) => {
    if (++calls === 2) {
      const students = new StudentService(connection.db, auth),
        p = students.get(1, studentId)
      students.save(1, {
        id: p.id,
        expectedUpdatedAt: p.updatedAt,
        data: { ...p.data, firstName: 'changed' },
        guardians: [],
      })
    }
    return original(sender, raw)
  })
  await expect(run(input, 1)).rejects.toThrow('ข้อมูลหรือสิทธิ์เปลี่ยน')
  spy.mockRestore()
  expect(readFileSync(file, 'utf8')).toBe('original')
  const destination = join(folder, 'directory.csv')
  mkdirSync(destination)
  vi.mocked(dialog.showSaveDialog).mockResolvedValueOnce({ canceled: false, filePath: destination })
  await expect(run(input, 1)).rejects.toThrow()
  expect(readdirSync(folder).filter((f) => f.startsWith('.school-export'))).toEqual([])
  destroyed = true
  await expect(run(input, 1)).rejects.toThrow('หน้าต่างถูกปิด')
  destroyed = false
  expect(readFileSync(file, 'utf8')).toBe('original')
  vi.mocked(dialog.showSaveDialog).mockImplementationOnce(async () => {
    auth.logout(1)
    return { canceled: false, filePath: file }
  })
  await expect(run(input, 1)).rejects.toThrow('เข้าสู่ระบบ')
  expect(readFileSync(file, 'utf8')).toBe('original')
  expect(existsSync(join(folder, 'school.db'))).toBe(true)
})
it('exports only matching active student records and never accepts inverted dates', () => {
  expect(exportSchema.safeParse({ ...input, from: '2026-06-01' }).success).toBe(false)
  expect(
    exportSchema.safeParse({ ...input, kind: 'attendance', from: '2026-06-02', to: '2026-06-01' })
      .success,
  ).toBe(false)
  expect(service.prepare(1, { ...input, search: '%_' }).table.rows).toHaveLength(0)
  const students = new StudentService(connection.db, auth),
    p = students.get(1, studentId)
  students.save(1, {
    id: p.id,
    expectedUpdatedAt: p.updatedAt,
    data: { ...p.data, active: false },
    guardians: [],
  })
  expect(service.prepare(1, input).table.rows).toHaveLength(0)
  expect(service.prepare(1, { ...input, includeHistory: true }).table.rows).toHaveLength(1)
  const foreign = randomUUID(),
    now = new Date().toISOString()
  connection.sqlite
    .prepare('INSERT INTO school (id,code,name_th,created_at,updated_at) VALUES (?,?,?,?,?)')
    .run(foreign, 'FOREIGN', 'Foreign', now, now)
  connection.sqlite
    .prepare(
      'INSERT INTO student (id,school_id,student_code,first_name,last_name,admission_date,created_at,updated_at,gender,status) VALUES (?,?,?,?,?,?,?,?,?,?)',
    )
    .run(
      randomUUID(),
      foreign,
      'FOREIGN',
      'Hidden',
      'Hidden',
      '2026-05-01',
      now,
      now,
      'unspecified',
      'studying',
    )
  expect(service.prepare(1, { ...input, includeHistory: true }).table.rows).toHaveLength(1)
  expect(
    service.prepare(1, { ...input, includeHistory: true, search: 'FOREIGN' }).table.rows,
  ).toHaveLength(0)
})
it.each([
  { read: 'school', write: undefined },
  { read: undefined, write: 'school' },
  { read: 'school', write: 'assigned' },
  { read: 'assigned', write: 'school' },
] as { read?: Scope; write?: Scope }[])(
  'denies incomplete or unprofiled export scopes $read/$write',
  async (scopes) => {
    const roles = new RoleService(connection.db, auth)
    roles.save(1, {
      code: 'export_test',
      name: 'Export test',
      grants: [
        ...(scopes.read ? [{ code: 'student.read' as const, scope: scopes.read }] : []),
        ...(scopes.write ? [{ code: 'student.export' as const, scope: scopes.write }] : []),
      ],
    })
    await new UserService(connection.db, auth).create(1, {
      username: 'export.test',
      password: 'export test password',
      email: '',
      roleIds: [roles.list(1).find((r) => r.code === 'export_test')!.id],
    })
    await auth.login(2, { username: 'export.test', password: 'export test password' })
    await expect(run(input, 2)).rejects.toThrow()
    expect(dialog.showSaveDialog).not.toHaveBeenCalled()
  },
)
