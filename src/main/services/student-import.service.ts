import { randomUUID } from 'node:crypto'
import { basename } from 'node:path'
import type { SchoolDatabase } from '../database/database'
import type { AuthService } from './auth.service'
import { StudentService } from './student.service'
import { StudentRepository } from '../repositories/student.repository'
import { AuditRepository } from '../repositories/audit.repository'
import { studentDataSchema, type StudentData } from '../../shared/schemas/student'
import {
  importPageSchema,
  importTokenSchema,
  type ImportPreview,
  type ImportRow,
} from '../../shared/schemas/student-import'
import { importColumns, importLimit } from './student-import-file'
import { validateStudentDates } from './student-rules'
import { AppError } from '../utils/errors'

type Ticket = { userId: string; schoolId: string; generation: number }
type CheckedRow = ImportRow & { data?: StudentData }
export class StudentImportService {
  private generation = 0
  private timer?: NodeJS.Timeout
  private pending?: { ticket: Ticket; preview: ImportPreview; rows: CheckedRow[] }
  constructor(
    private readonly db: SchoolDatabase,
    private readonly auth: AuthService,
  ) {}
  authorize(sender: number) {
    const { user } = this.auth.authorize(sender, 'student.import')
    this.auth.authorize(sender, 'student.create')
    return { userId: user.id, schoolId: user.schoolId, generation: this.generation }
  }
  clear() {
    this.pending = undefined
    clearTimeout(this.timer)
    this.timer = undefined
    this.generation++
  }
  begin(sender: number) {
    this.authorize(sender)
    this.clear()
    return this.authorize(sender)
  }
  check(sender: number, ticket: Ticket) {
    if (JSON.stringify(this.authorize(sender)) !== JSON.stringify(ticket))
      throw new AppError('FORBIDDEN', 'ผู้ใช้หรือสิทธิ์เปลี่ยน กรุณาเลือกไฟล์ใหม่')
  }
  private validate(
    sender: number,
    schoolId: string,
    records: Record<string, string>[],
    db = this.db,
  ): CheckedRow[] {
    const counts = new Map<string, number>()
    for (const record of records) {
      const code = record.studentCode?.trim() ?? ''
      counts.set(code, (counts.get(code) ?? 0) + 1)
    }
    const existing = new StudentRepository(db).existingCodes(schoolId, [...counts.keys()])
    const canArchive = this.auth.canGrant(sender, 'student.delete', 'school')
    return records.map((record, index) => {
      const values = Object.fromEntries(
        importColumns.map((key) => [key, record[key]?.trim() ?? '']),
      )
      const errors: string[] = []
      for (const [key, value] of Object.entries(record)) {
        if (!importColumns.includes(key)) errors.push(`ไม่รู้จักคอลัมน์ ${key}`)
        // eslint-disable-next-line no-control-regex -- Reject prohibited control characters in imported data.
        if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value) || /^\s*[=+\-@]/.test(value))
          errors.push(`${key}: ห้ามใช้สูตรหรืออักขระควบคุม`)
      }
      const parsed = studentDataSchema.safeParse({
        ...values,
        birthDate: values.birthDate || null,
        admissionDate: values.admissionDate || null,
        gender: values.gender || 'unspecified',
        status: values.status || 'studying',
        active:
          values.active === '' || values.active === 'true'
            ? true
            : values.active === 'false'
              ? false
              : values.active,
      })
      if (!parsed.success)
        errors.push(
          ...parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`),
        )
      else {
        try {
          validateStudentDates(parsed.data)
        } catch (error) {
          if (!(error instanceof AppError)) throw error
          errors.push(error.message)
        }
        if (!parsed.data.active && !canArchive)
          errors.push('ต้องมีสิทธิ์ปิดใช้งานนักเรียนสำหรับ active=false')
        for (const [key, value] of Object.entries(parsed.data)) values[key] = String(value ?? '')
      }
      if ((counts.get(values.studentCode!) ?? 0) > 1) errors.push('รหัสนักเรียนซ้ำในไฟล์')
      if (existing.has(values.studentCode!))
        errors.push('รหัสนักเรียนมีอยู่แล้วในโรงเรียน รวมรายการที่ปิดใช้งาน')
      return {
        id: String(index + 1),
        values,
        errors,
        data: parsed.success ? parsed.data : undefined,
      }
    })
  }
  stage(
    sender: number,
    ticket: Ticket,
    fileName: string,
    records: Record<string, string>[],
  ): ImportPreview {
    this.check(sender, ticket)
    if (!records.length || records.length > importLimit)
      throw new AppError('VALIDATION_ERROR', 'ต้องมี 1–10,000 รายการ')
    const rows = this.validate(sender, ticket.schoolId, records)
    const preview: ImportPreview = {
      token: randomUUID(),
      fileName: basename(fileName),
      total: rows.length,
      invalidRows: rows.filter((row) => row.errors.length).length,
      expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
    }
    clearTimeout(this.timer)
    this.pending = { ticket, preview, rows }
    this.timer = setTimeout(() => this.clear(), 15 * 60_000).unref()
    return { ...preview }
  }
  private batch(sender: number, raw: unknown) {
    const { token } = importTokenSchema.parse(raw),
      batch = this.pending
    this.authorize(sender)
    if (
      !batch ||
      batch.preview.token !== token ||
      Date.now() >= Date.parse(batch.preview.expiresAt)
    )
      throw new AppError('CONFLICT', 'ตัวอย่างหมดอายุหรือถูกใช้แล้ว กรุณาเลือกไฟล์ใหม่')
    this.check(sender, batch.ticket)
    return batch
  }
  page(sender: number, raw: unknown) {
    const input = importPageSchema.parse(raw),
      batch = this.batch(sender, { token: input.token })
    const rows = input.errorsOnly ? batch.rows.filter((row) => row.errors.length) : batch.rows
    return {
      total: rows.length,
      items: rows
        .slice((input.page - 1) * 25, input.page * 25)
        .map(({ id, values, errors }) => ({ id, values: { ...values }, errors: [...errors] })),
    }
  }
  discard(sender: number, raw: unknown) {
    this.batch(sender, raw)
    this.clear()
    return null
  }
  commit(sender: number, raw: unknown) {
    const batch = this.batch(sender, raw)
    if (batch.preview.invalidRows)
      throw new AppError('VALIDATION_ERROR', 'แก้ไขข้อผิดพลาดในไฟล์แล้วเลือกไฟล์ใหม่ก่อนนำเข้า')
    this.db.transaction(
      (db) => {
        const rows = this.validate(
          sender,
          batch.ticket.schoolId,
          batch.rows.map((row) => row.values),
          db,
        )
        if (rows.some((row) => row.errors.length))
          throw new AppError('CONFLICT', 'ข้อมูลหรือสิทธิ์เปลี่ยน กรุณาเลือกไฟล์เพื่อตรวจสอบใหม่')
        const students = new StudentService(db, this.auth)
        const studentIds = rows.map(
          (row) => students.save(sender, { data: row.data!, guardians: [] }).id,
        )
        new AuditRepository(db).append(
          batch.ticket.userId,
          'student.import',
          'student-import',
          batch.preview.token,
          null,
          { count: rows.length, studentIds },
        )
      },
      { behavior: 'immediate' },
    )
    const count = batch.preview.total
    this.clear()
    return { count }
  }
}
