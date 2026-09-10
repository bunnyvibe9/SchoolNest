import { z } from 'zod'
import { listSchema } from './user'

const name = z.string().trim().min(1).max(200)
const code = z.string().trim().min(1).max(40)
const optionalText = z.string().trim().max(200).default('')
export const yearDataSchema = z.strictObject({
  name,
  startDate: z.iso.date(),
  endDate: z.iso.date(),
  isCurrent: z.boolean(),
  active: z.boolean(),
})
export const semesterDataSchema = yearDataSchema.extend({
  academicYearId: z.uuid(),
  termNo: z.number().int().min(1).max(12),
})
export const levelDataSchema = z.strictObject({
  code,
  nameTh: name,
  nameEn: optionalText,
  levelNo: z.number().int().min(0).max(99),
  sortOrder: z.number().int().min(0).max(999),
  active: z.boolean(),
})
export const employeeDataSchema = z.strictObject({
  employeeCode: code,
  prefix: optionalText,
  firstName: name,
  lastName: name,
  firstNameEn: optionalText,
  lastNameEn: optionalText,
  phone: z.string().trim().max(30).default(''),
  email: z.union([z.email(), z.literal('')]),
  position: optionalText,
  department: optionalText,
  hireDate: z.iso.date().nullable(),
  status: z.enum(['active', 'resigned', 'retired', 'suspended']),
  active: z.boolean(),
  teachingRoles: z
    .array(z.enum(['teacher', 'homeroom_teacher']))
    .max(2)
    .refine((values) => new Set(values).size === values.length),
})
export const classroomDataSchema = z.strictObject({
  academicYearId: z.uuid(),
  gradeLevelId: z.uuid(),
  code,
  name,
  homeroomTeacherId: z.uuid().nullable(),
  capacity: z.number().int().min(1).max(1000),
  active: z.boolean(),
})
export const subjectDataSchema = z.strictObject({
  code,
  nameTh: name,
  nameEn: optionalText,
  description: z.string().trim().max(2000),
  credit: z.number().min(0).max(100),
  active: z.boolean(),
})
export const courseDataSchema = z.strictObject({
  semesterId: z.uuid(),
  subjectId: z.uuid(),
  classroomId: z.uuid(),
  gradingSchemeId: z.uuid(),
  code,
  maxScore: z.number().positive().max(10000),
  active: z.boolean(),
  teachers: z
    .array(z.strictObject({ teacherId: z.uuid(), role: z.enum(['main', 'assistant']) }))
    .max(50)
    .refine((rows) => new Set(rows.map((row) => row.teacherId)).size === rows.length)
    .refine((rows) => rows.filter((row) => row.role === 'main').length <= 1),
})
export const academicSchemas = {
  year: yearDataSchema,
  semester: semesterDataSchema,
  level: levelDataSchema,
  employee: employeeDataSchema,
  classroom: classroomDataSchema,
  subject: subjectDataSchema,
  course: courseDataSchema,
} as const
export type AcademicKind = keyof typeof academicSchemas
export type AcademicData<K extends AcademicKind> = z.infer<(typeof academicSchemas)[K]>
const version = { id: z.uuid().optional(), expectedUpdatedAt: z.iso.datetime().optional() }
export const saveAcademicSchema = z
  .discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('year'), data: yearDataSchema, ...version }),
    z.strictObject({ kind: z.literal('semester'), data: semesterDataSchema, ...version }),
    z.strictObject({ kind: z.literal('level'), data: levelDataSchema, ...version }),
    z.strictObject({ kind: z.literal('employee'), data: employeeDataSchema, ...version }),
    z.strictObject({ kind: z.literal('classroom'), data: classroomDataSchema, ...version }),
    z.strictObject({ kind: z.literal('subject'), data: subjectDataSchema, ...version }),
    z.strictObject({ kind: z.literal('course'), data: courseDataSchema, ...version }),
  ])
  .refine((input) => !!input.id === !!input.expectedUpdatedAt, {
    message: 'ต้องส่งเวอร์ชันข้อมูลเมื่อแก้ไข',
  })
export type SaveAcademicInput = z.infer<typeof saveAcademicSchema>
export type AcademicItem = {
  [K in AcademicKind]: {
    kind: K
    id: string
    updatedAt: string
    data: AcademicData<K>
    context?: string
    label?: string
  }
}[AcademicKind]
export const academicListSchema = listSchema.extend({
  active: z.boolean().optional(),
  parentId: z.uuid().optional(),
  teachersOnly: z.boolean().optional(),
})
export type AcademicListInput = z.infer<typeof academicListSchema>
export const academicIdSchema = z.strictObject({ id: z.uuid() })
export const academicKindSchema = z.enum([
  'year',
  'semester',
  'level',
  'employee',
  'classroom',
  'subject',
  'course',
])
export const referenceListSchema = academicListSchema.extend({ kind: academicKindSchema })
export const referenceGetSchema = academicIdSchema.extend({ kind: academicKindSchema })
export interface AcademicReference {
  id: string
  label: string
  parentId?: string
}
