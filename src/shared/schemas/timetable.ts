import { z } from 'zod'
import { listSchema } from './user'
const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
export const timetableDataSchema = z.strictObject({
  courseId: z.uuid(),
  weekday: z.number().int().min(1).max(7),
  startTime: time,
  endTime: time,
  active: z.boolean(),
})
export const timetableSaveSchema = timetableDataSchema
  .extend({ id: z.uuid().optional(), expectedUpdatedAt: z.iso.datetime().optional() })
  .refine((v) => v.startTime < v.endTime, 'เวลาเริ่มต้องก่อนเวลาสิ้นสุด')
  .refine((v) => !v.id || !!v.expectedUpdatedAt, 'ต้องระบุรุ่นข้อมูลก่อนแก้ไข')
export const timetableListSchema = listSchema.extend({
  courseId: z.uuid().optional(),
  semesterId: z.uuid().optional(),
  weekday: z.number().int().min(1).max(7).optional(),
  active: z.boolean().optional(),
})
export const timetableExceptionListSchema = listSchema.extend({
  timetableId: z.uuid(),
  date: z.iso.date().optional(),
})
export const timetableExceptionSaveSchema = z
  .strictObject({
    timetableId: z.uuid(),
    date: z.iso.date(),
    mode: z.enum(['cancel', 'override', 'restore']),
    startTime: time.nullable(),
    endTime: time.nullable(),
    reason: z.string().trim().min(1).max(1000),
    expectedUpdatedAt: z.iso.datetime().optional(),
    expectedTimetableUpdatedAt: z.iso.datetime(),
  })
  .refine(
    (v) =>
      v.mode === 'override'
        ? v.startTime !== null && v.endTime !== null && v.startTime < v.endTime
        : v.startTime === null && v.endTime === null,
    'การปรับเวลาต้องระบุเวลาเริ่มก่อนเวลาสิ้นสุด ส่วนงดเรียนหรือคืนตารางเดิมต้องไม่ระบุเวลา',
  )
export type TimetableExceptionListInput = z.infer<typeof timetableExceptionListSchema>
export type TimetableExceptionSaveInput = z.infer<typeof timetableExceptionSaveSchema>
export interface TimetableExceptionItem {
  id: string
  timetableId: string
  date: string
  mode: 'cancel' | 'override' | 'restore'
  startTime: string | null
  endTime: string | null
  reason: string
  createdAt: string
  updatedAt: string
}
export type TimetableData = z.infer<typeof timetableDataSchema>
export type TimetableSaveInput = z.infer<typeof timetableSaveSchema>
export type TimetableListInput = z.infer<typeof timetableListSchema>
export interface TimetableItem extends TimetableData {
  id: string
  updatedAt: string
  courseCode: string
  subjectName: string
  classroomName: string
  semesterName: string
  yearName: string
}
export const weekdays = [
  'จันทร์',
  'อังคาร',
  'พุธ',
  'พฤหัสบดี',
  'ศุกร์',
  'เสาร์',
  'อาทิตย์',
] as const
