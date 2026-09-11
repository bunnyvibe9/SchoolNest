import { z } from 'zod'
import { timetableDataSchema } from './timetable'
import { listSchema } from './user'
export const attendanceStatusSchema = z.enum(['present', 'absent', 'late', 'excused'])
export const attendanceListSchema = listSchema.extend({
  date: z.iso.date().optional(),
  status: z.enum(['draft', 'saved', 'cancelled']).optional(),
})
export const studentAttendanceSchema = attendanceListSchema.extend({ studentId: z.uuid() })
export type StudentAttendanceInput = z.infer<typeof studentAttendanceSchema>
export interface StudentAttendanceItem extends AttendanceSummary {
  studentCode: string
  studentName: string
  studentStatus: z.infer<typeof attendanceStatusSchema> | null
  note: string
}
export const attendanceCreateSchema = z.union([
  z.strictObject({ timetableId: z.uuid(), date: z.iso.date() }),
  z
    .strictObject({
      courseId: z.uuid(),
      date: z.iso.date(),
      startTime: timetableDataSchema.shape.startTime,
      endTime: timetableDataSchema.shape.endTime,
      creationNote: z.string().trim().min(1).max(1000),
    })
    .refine((v) => v.startTime < v.endTime, 'เวลาเริ่มต้องก่อนเวลาสิ้นสุด'),
])
const version = { id: z.uuid(), expectedUpdatedAt: z.iso.datetime() }
export const attendanceSaveSchema = z
  .strictObject({
    ...version,
    complete: z.boolean(),
    entries: z
      .array(
        z.strictObject({
          studentId: z.uuid(),
          status: attendanceStatusSchema.nullable(),
          note: z.string().trim().max(500),
        }),
      )
      .max(1000),
  })
  .refine(
    (v) => new Set(v.entries.map((e) => e.studentId)).size === v.entries.length,
    'รายชื่อนักเรียนซ้ำ',
  )
export const attendanceTransitionSchema = z.strictObject({
  ...version,
  action: z.enum(['reopen', 'cancel']),
  reason: z.string().trim().min(1).max(1000),
})
export type AttendanceListInput = z.infer<typeof attendanceListSchema>
export type AttendanceCreateInput = z.infer<typeof attendanceCreateSchema>
export type AttendanceSaveInput = z.infer<typeof attendanceSaveSchema>
export type AttendanceTransitionInput = z.infer<typeof attendanceTransitionSchema>
export interface AttendanceSummary {
  id: string
  timetableId: string | null
  creationNote: string
  courseId: string
  date: string
  startTime: string
  endTime: string
  label: string
  status: 'draft' | 'saved' | 'cancelled'
  reason: string
  updatedAt: string
}
export interface AttendanceEntry {
  studentId: string
  studentCode: string
  studentName: string
  status: z.infer<typeof attendanceStatusSchema> | null
  note: string
}
export interface AttendanceDetails extends AttendanceSummary {
  entries: AttendanceEntry[]
}
export const attendanceLabels = {
  present: 'มาเรียน',
  absent: 'ขาดเรียน',
  late: 'มาสาย',
  excused: 'ลา',
} as const
export const sessionLabels = {
  draft: 'ฉบับร่าง',
  saved: 'บันทึกสมบูรณ์',
  cancelled: 'ยกเลิก',
} as const
