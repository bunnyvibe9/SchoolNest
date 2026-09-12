import type { StudentData } from '../../shared/schemas/student'
import { assertRule } from './academic-rules'
import { schoolDate } from './enrollment-rules'
export function validateStudentDates(data: StudentData, today = schoolDate()) {
  assertRule(!data.birthDate || data.birthDate <= today, 'วันเกิดต้องไม่อยู่ในอนาคต')
  assertRule(
    !data.birthDate || !data.admissionDate || data.birthDate <= data.admissionDate,
    'วันรับเข้าต้องไม่ก่อนวันเกิด',
  )
}
