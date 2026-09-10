import { z } from 'zod'

const date = z.iso.date()
const label = z.string().trim().min(1).max(200)
export const usernameSchema = z
  .string()
  .trim()
  .min(3)
  .max(64)
  .regex(/^[a-zA-Z0-9._-]+$/)
export const passwordSchema = z.string().min(12).max(128)
export const setupSchema = z
  .strictObject({
    school: z.strictObject({
      code: z.string().trim().min(1).max(30),
      nameTh: label,
      nameEn: z.string().trim().max(200),
      address: z.string().trim().max(1000),
      phone: z.string().trim().max(30),
      email: z.union([z.email(), z.literal('')]),
    }),
    academicYear: z.strictObject({ name: label, startDate: date, endDate: date }),
    semester: z.strictObject({
      name: label,
      termNo: z.number().int().min(1).max(12),
      startDate: date,
      endDate: date,
    }),
    admin: z.strictObject({ username: usernameSchema, password: passwordSchema }),
  })
  .superRefine((data, ctx) => {
    if (data.academicYear.startDate > data.academicYear.endDate)
      ctx.addIssue({
        code: 'custom',
        path: ['academicYear', 'endDate'],
        message: 'วันสิ้นสุดต้องไม่ก่อนวันเริ่มต้น',
      })
    if (
      data.semester.startDate > data.semester.endDate ||
      data.semester.startDate < data.academicYear.startDate ||
      data.semester.endDate > data.academicYear.endDate
    )
      ctx.addIssue({
        code: 'custom',
        path: ['semester', 'endDate'],
        message: 'ภาคเรียนต้องอยู่ภายในปีการศึกษา',
      })
  })
export const loginSchema = z.strictObject({
  username: usernameSchema,
  password: z.string().min(1).max(128),
})
export type SetupInput = z.infer<typeof setupSchema>
export type LoginInput = z.infer<typeof loginSchema>
