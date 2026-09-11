import { randomUUID, createHash } from 'node:crypto'
import { z } from 'zod'
import type { SchoolDatabase } from '../database/database'
import type { AuthService } from './auth.service'
import { AssessmentService } from './assessment.service'
import { AssessmentRepository } from '../repositories/assessment.repository'
import { ScoresRepository } from '../repositories/scores.repository'
import { AcademicRepository } from '../repositories/academic.repository'
import { AttendanceRepository } from '../repositories/attendance.repository'
import { AuditRepository } from '../repositories/audit.repository'
import { assertRule, owned } from './academic-rules'
import { AppError } from '../utils/errors'
import { schoolDate } from './enrollment-rules'
import { calculateGrade } from './grade-calculation'
import {
  studentGradeHistorySchema,
  type StudentGradeHistoryInput,
  scoreSheetCreateSchema,
  scoresSaveSchema,
  scoreSheetCancelSchema,
  gradeFinalizeSchema,
  gradeReopenSchema,
  type ScoreSheetCreateInput,
  type ScoresSaveInput,
  type ScoreSheetCancelInput,
  type GradeFinalizeInput,
  type GradeReopenInput,
  type GradeSnapshot,
  type GradePreview,
} from '../../shared/schemas/scores'
export class ScoresService {
  constructor(
    private readonly db: SchoolDatabase,
    private readonly auth: AuthService,
  ) {}
  private context(
    db: SchoolDatabase,
    sender: number,
    permission: 'grade.read' | 'grade.manage',
    courseId: string,
  ) {
    z.uuid().parse(courseId)
    const scope = new AssessmentService(db, this.auth).scope(sender, permission),
      offering = new AssessmentRepository(db).course(
        scope.user.schoolId,
        courseId,
        scope.employeeId,
      )
    if (!offering) throw new AppError('NOT_FOUND', 'ไม่พบรายวิชาที่คุณมีสิทธิ์เข้าถึง')
    return { ...scope, offering }
  }
  private sheetContext(
    db: SchoolDatabase,
    sender: number,
    id: string,
    permission: 'grade.read' | 'grade.manage',
  ) {
    z.uuid().parse(id)
    this.auth.authorize(sender, permission, ['school', 'assigned'])
    const r = new ScoresRepository(db),
      sheet = r.sheet(id),
      definition = sheet ? new AssessmentRepository(db).find(sheet.assessmentId) : undefined
    if (!sheet || !definition) throw new AppError('NOT_FOUND', 'ไม่พบใบคะแนน')
    return { ...this.context(db, sender, permission, definition.courseId), sheet, definition, r }
  }
  private editable(r: ScoresRepository, courseId: string) {
    assertRule(!r.current(courseId), 'ต้องเปิดแก้ไขผลการเรียนก่อนเปลี่ยนคะแนน')
  }
  private details(r: ScoresRepository, id: string, courseId: string) {
    const row = r.sheet(id)!
    return {
      ...row,
      maxScore: row.maxScore.toFixed(2),
      entries: r.entries(id),
      assessmentActive: r
        .assessments(courseId)
        .some((definition) => definition.id === row.assessmentId && definition.active),
      finalized: !!r.current(courseId),
    }
  }
  studentHistory(sender: number, raw: StudentGradeHistoryInput) {
    const scope = new AssessmentService(this.db, this.auth).scope(sender, 'grade.read')
    return new ScoresRepository(this.db).studentHistory(
      scope.user.schoolId,
      studentGradeHistorySchema.parse(raw),
      scope.employeeId,
    )
  }
  book(sender: number, courseId: string) {
    const { offering } = this.context(this.db, sender, 'grade.read', courseId),
      r = new ScoresRepository(this.db)
    return {
      courseId,
      label: offering.code,
      assessments: r.assessments(courseId).map((row) => ({
        ...row,
        maxScore: row.maxScore.toFixed(2),
        weight: row.weight.toFixed(2),
      })),
      sheets: r.sheets(courseId).map((row) => ({ ...row, maxScore: row.maxScore.toFixed(2) })),
      revisions: r.revisions(courseId),
    }
  }
  get(sender: number, id: string) {
    const { r, definition } = this.sheetContext(this.db, sender, id, 'grade.read')
    return this.details(r, id, definition.courseId)
  }
  create(sender: number, raw: ScoreSheetCreateInput) {
    const input = scoreSheetCreateSchema.parse(raw)
    this.auth.authorize(sender, 'grade.manage', ['school', 'assigned'])
    return this.db.transaction(
      (db) => {
        const definition = new AssessmentRepository(db).find(input.assessmentId)
        if (!definition) throw new AppError('NOT_FOUND', 'ไม่พบรายการประเมิน')
        const { user, offering } = this.context(db, sender, 'grade.manage', definition.courseId),
          r = new ScoresRepository(db),
          a = new AcademicRepository(db)
        this.editable(r, offering.id)
        assertRule(offering.active && definition.active, 'รายวิชาและรายการประเมินต้องเปิดใช้งาน')
        assertRule(!r.activeSheet(definition.id), 'มีใบคะแนนที่ใช้งานอยู่แล้ว')
        const term = a.term(offering.semesterId)!,
          year = owned(a.year(term.academicYearId), user.schoolId, true)
        owned(a.room(offering.classroomId), user.schoolId, true)
        assertRule(
          term.active &&
            input.rosterDate >= term.startDate &&
            input.rosterDate <= term.endDate &&
            input.rosterDate <= schoolDate(),
          'วันอ้างอิงต้องอยู่ในภาคเรียนและไม่เป็นวันล่วงหน้า',
        )
        const anchor = r.sheets(offering.id).find((row) => !row.cancelled)
        assertRule(
          !anchor || anchor.rosterDate === input.rosterDate,
          'ใบคะแนนในรายวิชาต้องใช้วันอ้างอิงเดียวกัน',
        )
        const roster = new AttendanceRepository(db).roster(
          user.schoolId,
          offering.classroomId,
          year.id,
          input.rosterDate,
        )
        assertRule(
          roster.length > 0 && roster.length <= 1000,
          'ต้องมีนักเรียน 1–1,000 คนในวันอ้างอิง',
        )
        const id = randomUUID(),
          now = new Date().toISOString()
        r.create(
          {
            id,
            assessmentId: definition.id,
            assessmentName: definition.name,
            maxScore: definition.maxScore,
            rosterDate: input.rosterDate,
            createdAt: now,
            updatedAt: now,
          },
          roster,
        )
        new AuditRepository(db).append(user.id, 'scores.create', 'score_sheet', id, null, {
          assessmentId: definition.id,
          rosterDate: input.rosterDate,
          studentIds: roster.map((row) => row.studentId),
        })
        return this.details(r, id, offering.id)
      },
      { behavior: 'immediate' },
    )
  }
  save(sender: number, raw: ScoresSaveInput) {
    const input = scoresSaveSchema.parse(raw)
    return this.db.transaction(
      (db) => {
        const { user, definition, sheet, r } = this.sheetContext(
          db,
          sender,
          input.id,
          'grade.manage',
        )
        this.editable(r, definition.courseId)
        assertRule(!sheet.cancelled && definition.active, 'ใบคะแนนหรือรายการประเมินถูกปิดใช้งาน')
        assertRule(
          sheet.updatedAt === input.expectedUpdatedAt,
          'ข้อมูลถูกเปลี่ยนแล้ว กรุณาโหลดใหม่',
        )
        const entries = r.entries(sheet.id),
          ids = new Set(entries.map((row) => row.studentId))
        assertRule(
          entries.length === input.entries.length &&
            input.entries.every((row) => ids.has(row.studentId)),
          'รายชื่อต้องตรงกับใบคะแนนทุกคน',
        )
        assertRule(
          input.entries.every((row) => row.score === null || Number(row.score) <= sheet.maxScore),
          'คะแนนต้องไม่เกินคะแนนเต็ม',
        )
        const now = new Date(Math.max(Date.now(), Date.parse(sheet.updatedAt) + 1)).toISOString()
        r.save(sheet.id, input.entries, now)
        new AuditRepository(db).append(
          user.id,
          'scores.save',
          'score_sheet',
          sheet.id,
          { entries: entries.map(({ studentId, score }) => ({ studentId, score })) },
          { entries: input.entries },
        )
        return this.details(r, sheet.id, definition.courseId)
      },
      { behavior: 'immediate' },
    )
  }
  cancel(sender: number, raw: ScoreSheetCancelInput) {
    const input = scoreSheetCancelSchema.parse(raw)
    return this.db.transaction(
      (db) => {
        const { user, definition, sheet, r } = this.sheetContext(
          db,
          sender,
          input.id,
          'grade.manage',
        )
        this.editable(r, definition.courseId)
        assertRule(
          !sheet.cancelled && sheet.updatedAt === input.expectedUpdatedAt,
          'ใบคะแนนถูกเปลี่ยนหรือยกเลิกแล้ว',
        )
        r.cancel(
          sheet.id,
          new Date(Math.max(Date.now(), Date.parse(sheet.updatedAt) + 1)).toISOString(),
          input.reason,
        )
        new AuditRepository(db).append(
          user.id,
          'scores.cancel',
          'score_sheet',
          sheet.id,
          { cancelled: false },
          { cancelled: true, reason: input.reason },
        )
        return this.details(r, sheet.id, definition.courseId)
      },
      { behavior: 'immediate' },
    )
  }
  private calculate(
    db: SchoolDatabase,
    sender: number,
    courseId: string,
    permission: 'grade.read' | 'grade.manage',
  ): GradePreview {
    const { user, offering } = this.context(db, sender, permission, courseId),
      r = new ScoresRepository(db),
      a = new AcademicRepository(db)
    this.editable(r, courseId)
    const definitions = r.assessments(courseId).filter((row) => row.active),
      sheets = definitions.map((row) => r.activeSheet(row.id))
    assertRule(
      definitions.length > 0 && sheets.every(Boolean),
      'ต้องสร้างใบคะแนนให้ครบทุกรายการที่เปิดใช้งาน',
    )
    const scores = definitions.map((definition, index) => ({
        assessmentId: definition.id,
        entries: r.entries(sheets[index]!.id),
      })),
      roster = scores[0]!.entries,
      ids = [...roster.map((row) => row.studentId)].sort().join(',')
    assertRule(
      roster.length > 0 &&
        scores.every(
          (set, index) =>
            set.entries.every((row) => row.score !== null) &&
            [...set.entries.map((row) => row.studentId)].sort().join(',') === ids &&
            sheets[index]!.rosterDate === sheets[0]!.rosterDate,
        ),
      'ใบคะแนนต้องใช้รายชื่อเดียวกันและมีคะแนนครบทุกคน (ศูนย์ไม่ใช่ช่องว่าง)',
    )
    const ranges = r.ranges(offering.gradingSchemeId),
      lookup = scores.map((set) => new Map(set.entries.map((row) => [row.studentId, row.score!]))),
      term = a.term(offering.semesterId)!,
      room = a.room(offering.classroomId)!,
      subject = a.subject(offering.subjectId)!,
      year = owned(a.year(term.academicYearId), user.schoolId)
    const snapshot: GradeSnapshot = {
      courseId,
      label: [offering.code, subject.nameTh, room.name, year.name, term.name].join(' · '),
      maxScore: String(offering.maxScore),
      rosterDate: sheets[0]!.rosterDate,
      assessments: definitions.map((row) => ({
        id: row.id,
        name: row.name,
        maxScore: String(row.maxScore),
        weight: String(row.weight),
      })),
      ranges,
      scores,
      results: roster.map((row) => ({
        studentId: row.studentId,
        studentCode: row.studentCode,
        studentName: row.studentName,
        ...calculateGrade(
          definitions.map((definition, index) => ({
            score: lookup[index]!.get(row.studentId)!,
            maxScore: String(definition.maxScore),
            weight: String(definition.weight),
          })),
          String(offering.maxScore),
          ranges,
        ),
      })),
    }
    const fingerprint = createHash('sha256')
      .update(
        JSON.stringify({
          snapshot,
          courseVersion: offering.updatedAt,
          assessmentVersions: definitions.map((row) => row.updatedAt),
          sheetVersions: sheets.map((row) => row!.updatedAt),
          revisions: r.revisions(courseId),
        }),
      )
      .digest('hex')
    return { snapshot, fingerprint }
  }
  preview(sender: number, courseId: string) {
    return this.calculate(this.db, sender, courseId, 'grade.read')
  }
  finalize(sender: number, raw: GradeFinalizeInput) {
    const input = gradeFinalizeSchema.parse(raw)
    return this.db.transaction(
      (db) => {
        const { user } = this.context(db, sender, 'grade.manage', input.courseId),
          preview = this.calculate(db, sender, input.courseId, 'grade.manage')
        assertRule(
          preview.fingerprint === input.fingerprint,
          'ข้อมูลถูกเปลี่ยนแล้ว กรุณาดูตัวอย่างใหม่',
        )
        const id = randomUUID(),
          r = new ScoresRepository(db),
          last = r.revisions(input.courseId).at(-1),
          now = new Date(
            Math.max(Date.now(), last ? Date.parse(last.reopenedAt ?? last.createdAt) + 1 : 0),
          ).toISOString()
        r.finalize(id, input.courseId, preview.snapshot, now)
        new AuditRepository(db).append(user.id, 'grade.finalize', 'grade_revision', id, null, {
          courseId: input.courseId,
          students: preview.snapshot.results.length,
        })
        return id
      },
      { behavior: 'immediate' },
    )
  }
  revision(sender: number, id: string) {
    z.uuid().parse(id)
    this.auth.authorize(sender, 'grade.read', ['school', 'assigned'])
    const r = new ScoresRepository(this.db),
      row = r.revisionHeader(id)
    if (!row) throw new AppError('NOT_FOUND', 'ไม่พบผลการเรียน')
    this.context(this.db, sender, 'grade.read', row.courseId)
    return r.revision(id)!.payload
  }
  reopen(sender: number, raw: GradeReopenInput) {
    const input = gradeReopenSchema.parse(raw)
    this.auth.authorize(sender, 'grade.manage', ['school', 'assigned'])
    return this.db.transaction(
      (db) => {
        const r = new ScoresRepository(db),
          row = r.revisionHeader(input.id)
        if (!row) throw new AppError('NOT_FOUND', 'ไม่พบผลการเรียน')
        const { user } = this.context(db, sender, 'grade.manage', row.courseId)
        assertRule(row.reopenedAt === null, 'ผลการเรียนถูกเปิดแก้ไขแล้ว')
        r.reopen(
          row.id,
          new Date(Math.max(Date.now(), Date.parse(row.createdAt) + 1)).toISOString(),
          input.reason,
        )
        new AuditRepository(db).append(
          user.id,
          'grade.reopen',
          'grade_revision',
          row.id,
          { finalized: true },
          { finalized: false, reason: input.reason },
        )
        return null
      },
      { behavior: 'immediate' },
    )
  }
}
