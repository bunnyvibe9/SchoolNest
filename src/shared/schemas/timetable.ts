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
