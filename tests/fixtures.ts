import type { StudentData } from '../src/shared/schemas/student'
import type { SetupInput } from '../src/shared/schemas/setup'
export const setupInput: SetupInput = {
  school: { code: 'TEST', nameTh: 'โรงเรียนทดสอบ', nameEn: '', address: '', phone: '', email: '' },
  academicYear: { name: '2569', startDate: '2026-05-01', endDate: '2027-04-30' },
  semester: { name: 'ภาคเรียนที่ 1', termNo: 1, startDate: '2026-05-01', endDate: '2026-10-31' },
  admin: { username: 'admin', password: 'a secure test password' },
}
export const billingStudent: StudentData = {
  studentCode: 'BILL-001',
  prefix: '',
  firstName: 'นักเรียนทดสอบ',
  lastName: 'การเงิน',
  firstNameEn: '',
  lastNameEn: '',
  nickname: '',
  nationalId: '',
  birthDate: null,
  gender: 'unspecified',
  phone: '',
  email: '',
  address: '',
  admissionDate: '2026-05-01',
  status: 'studying',
  active: true,
}
