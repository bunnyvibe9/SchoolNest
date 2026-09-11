import { listSchema } from './user'
import { z } from 'zod'
import type { AssessmentItem } from './assessment'
export const scoreValueSchema = z
  .string()
  .regex(/^(?:0|[1-9]\d{0,4})(?:\.\d{1,2})?$/)
  .refine((v) => Number(v) <= 10000)
export const scoreSheetCreateSchema = z.strictObject({
  assessmentId: z.uuid(),
  rosterDate: z.iso.date(),
})
export const scoresSaveSchema = z
  .strictObject({
    id: z.uuid(),
    expectedUpdatedAt: z.iso.datetime(),
    entries: z
      .array(z.strictObject({ studentId: z.uuid(), score: scoreValueSchema.nullable() }))
      .max(1000),
  })
  .refine(
    (v) => new Set(v.entries.map((e) => e.studentId)).size === v.entries.length,
    'นักเรียนซ้ำ',
  )
export const scoreSheetCancelSchema = z.strictObject({
  id: z.uuid(),
  expectedUpdatedAt: z.iso.datetime(),
  reason: z.string().trim().min(1).max(1000),
})
export const gradeFinalizeSchema = z.strictObject({
  courseId: z.uuid(),
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
})
export const gradeReopenSchema = z.strictObject({
  id: z.uuid(),
  reason: z.string().trim().min(1).max(1000),
})
export type ScoreSheetCreateInput = z.infer<typeof scoreSheetCreateSchema>
export type ScoresSaveInput = z.infer<typeof scoresSaveSchema>
export type ScoreSheetCancelInput = z.infer<typeof scoreSheetCancelSchema>
export type GradeFinalizeInput = z.infer<typeof gradeFinalizeSchema>
export type GradeReopenInput = z.infer<typeof gradeReopenSchema>
export interface ScoreEntry {
  studentId: string
  studentCode: string
  studentName: string
  score: string | null
}
export interface ScoreSheetSummary {
  id: string
  assessmentId: string
  rosterDate: string
  assessmentName: string
  maxScore: string
  cancelled: boolean
  reason: string
  updatedAt: string
}
export interface ScoreSheetDetails extends ScoreSheetSummary {
  entries: ScoreEntry[]
  assessmentActive: boolean
  finalized: boolean
}
export const studentGradeHistorySchema = listSchema.extend({
  studentId: z.uuid(),
  currentOnly: z.boolean().optional(),
})
export type StudentGradeHistoryInput = z.infer<typeof studentGradeHistorySchema>
export interface StudentGradeHistoryItem extends GradeResult {
  id: string
  courseId: string
  label: string
  maxScore: string
  rosterDate: string
  createdAt: string
  reopenedAt: string | null
  reason: string
}
export interface GradeResult {
  studentId: string
  studentCode: string
  studentName: string
  percentage: string
  coursePoints: string
  grade: string
  gradePoint: string
}
export interface GradeSnapshot {
  courseId: string
  label: string
  maxScore: string
  rosterDate: string
  assessments: { id: string; name: string; maxScore: string; weight: string }[]
  ranges: { minScore: number; maxScore: number; grade: string; gradePoint: number }[]
  scores: { assessmentId: string; entries: ScoreEntry[] }[]
  results: GradeResult[]
}
export interface GradeRevision {
  id: string
  createdAt: string
  reopenedAt: string | null
  reason: string
}
export interface GradeBook {
  courseId: string
  label: string
  assessments: AssessmentItem[]
  sheets: ScoreSheetSummary[]
  revisions: GradeRevision[]
}
export interface GradePreview {
  fingerprint: string
  snapshot: GradeSnapshot
}
