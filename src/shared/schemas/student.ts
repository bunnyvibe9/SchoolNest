import { z } from 'zod'
import { listSchema } from './user'
const text = z.string().trim().max(200)
export const studentDataSchema = z.strictObject({
  studentCode: z.string().trim().min(1).max(40),
  prefix: text,
  firstName: text.min(1),
  lastName: text.min(1),
  firstNameEn: text,
  lastNameEn: text,
  nickname: text,
  nationalId: z.union([z.literal(''), z.string().regex(/^\d{13}$/)]),
  birthDate: z.iso.date().nullable(),
  gender: z.enum(['male', 'female', 'unspecified']),
  phone: z.string().trim().max(30),
  email: z.union([z.email(), z.literal('')]),
  address: z.string().trim().max(2000),
  admissionDate: z.iso.date().nullable(),
  status: z.enum(['studying', 'graduated', 'transferred', 'withdrawn', 'suspended']),
  active: z.boolean(),
})
export const guardianDataSchema = z.strictObject({
  firstName: text.min(1),
  lastName: text.min(1),
  phone: z.string().trim().max(30),
  email: z.union([z.email(), z.literal('')]),
  address: z.string().trim().max(2000),
  occupation: text,
})
const guardianLink = z
  .strictObject({
    guardianId: z.uuid().optional(),
    data: guardianDataSchema.optional(),
    relationship: text.min(1),
    isPrimary: z.boolean(),
  })
  .refine(
    (v) => !!v.guardianId !== !!v.data,
    'เลือกผู้ปกครองเดิมหรือกรอกผู้ปกครองใหม่อย่างใดอย่างหนึ่ง',
  )
export const studentSaveSchema = z
  .strictObject({
    id: z.uuid().optional(),
    expectedUpdatedAt: z.iso.datetime().optional(),
    data: studentDataSchema,
    guardians: z.array(guardianLink).max(10),
  })
  .refine((v) => !!v.id === !!v.expectedUpdatedAt, 'ต้องระบุเวอร์ชันเมื่อแก้ไข')
  .refine(
    (v) => !v.guardians.length || v.guardians.filter((g) => g.isPrimary).length === 1,
    'เลือกผู้ติดต่อหลักหนึ่งคน',
  )
  .refine((v) => {
    const ids = v.guardians.flatMap((g) => (g.guardianId ? [g.guardianId] : []))
    return new Set(ids).size === ids.length
  }, 'ผู้ปกครองซ้ำ')
export const studentListSchema = listSchema.extend({
  active: z.boolean().optional(),
  classroomId: z.uuid().optional(),
})
export const enrollmentCreateSchema = z.strictObject({
  studentId: z.uuid(),
  academicYearId: z.uuid(),
  classroomId: z.uuid(),
  startDate: z.iso.date(),
})
export const enrollmentTransferSchema = z.strictObject({
  id: z.uuid(),
  expectedUpdatedAt: z.iso.datetime(),
  classroomId: z.uuid(),
  startDate: z.iso.date(),
  reason: z.string().trim().min(1).max(1000),
})
export const enrollmentCorrectTransferSchema = enrollmentTransferSchema.extend({
  historyId: z.uuid(),
})
export type EnrollmentCorrectTransferInput = z.infer<typeof enrollmentCorrectTransferSchema>
export const enrollmentEndSchema = z.strictObject({
  id: z.uuid(),
  expectedUpdatedAt: z.iso.datetime(),
  endDate: z.iso.date(),
  status: z.enum(['completed', 'withdrawn']),
  reason: z.string().trim().min(1).max(1000),
})
export const enrollmentReopenSchema = z.strictObject({
  id: z.uuid(),
  expectedUpdatedAt: z.iso.datetime(),
  reason: z.string().trim().min(1).max(1000),
})
export const enrollmentCancelTransferSchema = enrollmentReopenSchema.extend({ historyId: z.uuid() })
export type EnrollmentCancelTransferInput = z.infer<typeof enrollmentCancelTransferSchema>
export type EnrollmentReopenInput = z.infer<typeof enrollmentReopenSchema>
export type StudentData = z.infer<typeof studentDataSchema>
export type GuardianData = z.infer<typeof guardianDataSchema>
export type StudentSaveInput = z.infer<typeof studentSaveSchema>
export type StudentListInput = z.infer<typeof studentListSchema>
export type EnrollmentCreateInput = z.infer<typeof enrollmentCreateSchema>
export type EnrollmentTransferInput = z.infer<typeof enrollmentTransferSchema>
export type EnrollmentEndInput = z.infer<typeof enrollmentEndSchema>
export interface StudentSummary {
  id: string
  studentCode: string
  firstName: string
  lastName: string
  status: StudentData['status']
  active: boolean
  updatedAt: string
  classroomName: string | null
}
export interface GuardianDetails extends GuardianData {
  updatedAt: string
  id: string
  relationship: string
  isPrimary: boolean
}
export interface EnrollmentDetails {
  id: string
  academicYearId: string
  yearName: string
  status: 'active' | 'completed' | 'withdrawn'
  updatedAt: string
  endDate: string | null
  reason: string
  cancelledHistory: (EnrollmentDetails['history'][number] & {
    cancelledAt: string | null
    cancellationReason: string
  })[]
  history: {
    id: string
    classroomId: string
    classroomName: string
    startDate: string
    endDate: string | null
    reason: string
  }[]
}
export interface StudentDetails {
  classroomName: string | null
  id: string
  updatedAt: string
  data: StudentData
  guardians: GuardianDetails[]
  enrollments: EnrollmentDetails[]
}

export const guardianUpdateSchema = z.strictObject({
  id: z.uuid(),
  expectedUpdatedAt: z.iso.datetime(),
  data: guardianDataSchema,
})
export type GuardianUpdateInput = z.infer<typeof guardianUpdateSchema>
