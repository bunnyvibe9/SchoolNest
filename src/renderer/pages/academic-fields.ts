import type { AcademicData, AcademicKind, AcademicItem } from '../../shared/schemas/academic'
export interface AcademicField {
  key: string
  label: string
  type:
    'text' | 'email' | 'tel' | 'number' | 'date' | 'textarea' | 'checkbox' | 'select' | 'reference'
  required?: boolean
  min?: number
  max?: number
  step?: number
  reference?: AcademicKind
  choices?: { value: string; label: string }[]
}
const active: AcademicField = { key: 'active', label: 'เปิดใช้งาน', type: 'checkbox' }
const code: AcademicField = { key: 'code', label: 'รหัส', type: 'text', required: true }
const nameTh: AcademicField = { key: 'nameTh', label: 'ชื่อ (ไทย)', type: 'text', required: true }
const nameEn: AcademicField = { key: 'nameEn', label: 'ชื่อ (อังกฤษ)', type: 'text' }
const calendar: AcademicField[] = [
  { key: 'name', label: 'ชื่อ', type: 'text', required: true },
  { key: 'startDate', label: 'วันเริ่มต้น', type: 'date', required: true },
  { key: 'endDate', label: 'วันสิ้นสุด', type: 'date', required: true },
  { key: 'isCurrent', label: 'ใช้เป็นรายการปัจจุบัน', type: 'checkbox' },
  active,
]
export const academicFields: Record<AcademicKind, AcademicField[]> = {
  year: calendar,
  semester: [
    {
      key: 'academicYearId',
      label: 'ปีการศึกษา',
      type: 'reference',
      reference: 'year',
      required: true,
    },
    { key: 'termNo', label: 'ภาคเรียนที่', type: 'number', min: 1, max: 12, required: true },
    ...calendar,
  ],
  level: [
    code,
    nameTh,
    nameEn,
    { key: 'levelNo', label: 'ลำดับระดับชั้น', type: 'number', min: 0, max: 99, required: true },
    { key: 'sortOrder', label: 'ลำดับแสดงผล', type: 'number', min: 0, max: 999, required: true },
    active,
  ],
  employee: [
    { ...code, key: 'employeeCode', label: 'รหัสบุคลากร' },
    { key: 'prefix', label: 'คำนำหน้า', type: 'text' },
    { key: 'firstName', label: 'ชื่อ', type: 'text', required: true },
    { key: 'lastName', label: 'นามสกุล', type: 'text', required: true },
    { key: 'firstNameEn', label: 'ชื่อ (อังกฤษ)', type: 'text' },
    { key: 'lastNameEn', label: 'นามสกุล (อังกฤษ)', type: 'text' },
    { key: 'phone', label: 'โทรศัพท์', type: 'tel' },
    { key: 'email', label: 'อีเมล', type: 'email' },
    { key: 'position', label: 'ตำแหน่ง', type: 'text' },
    { key: 'department', label: 'ฝ่าย / แผนก', type: 'text' },
    { key: 'hireDate', label: 'วันที่เริ่มงาน', type: 'date' },
    {
      key: 'status',
      label: 'สถานะการทำงาน',
      type: 'select',
      choices: [
        { value: 'active', label: 'ปฏิบัติงาน' },
        { value: 'resigned', label: 'ลาออก' },
        { value: 'retired', label: 'เกษียณ' },
        { value: 'suspended', label: 'พักงาน' },
      ],
    },
    active,
  ],
  classroom: [
    code,
    { key: 'name', label: 'ชื่อห้องเรียน', type: 'text', required: true },
    {
      key: 'academicYearId',
      label: 'ปีการศึกษา',
      type: 'reference',
      reference: 'year',
      required: true,
    },
    {
      key: 'gradeLevelId',
      label: 'ระดับชั้น',
      type: 'reference',
      reference: 'level',
      required: true,
    },
    { key: 'homeroomTeacherId', label: 'ครูประจำชั้น', type: 'reference', reference: 'employee' },
    {
      key: 'capacity',
      label: 'จำนวนนักเรียนสูงสุด',
      type: 'number',
      min: 1,
      max: 1000,
      required: true,
    },
    active,
  ],
  subject: [
    code,
    nameTh,
    nameEn,
    { key: 'description', label: 'คำอธิบาย', type: 'textarea' },
    {
      key: 'credit',
      label: 'หน่วยกิต',
      type: 'number',
      min: 0,
      max: 100,
      step: 0.5,
      required: true,
    },
    active,
  ],
  course: [
    code,
    {
      key: 'semesterId',
      label: 'ภาคเรียน',
      type: 'reference',
      reference: 'semester',
      required: true,
    },
    { key: 'subjectId', label: 'วิชา', type: 'reference', reference: 'subject', required: true },
    {
      key: 'classroomId',
      label: 'ห้องเรียน',
      type: 'reference',
      reference: 'classroom',
      required: true,
    },
    {
      key: 'maxScore',
      label: 'คะแนนเต็มรายวิชา',
      type: 'number',
      min: 0.01,
      max: 10000,
      step: 0.01,
      required: true,
    },
    active,
  ],
}
export const academicDefaults = {
  year: { name: '', startDate: '', endDate: '', isCurrent: false, active: true },
  semester: {
    academicYearId: '',
    termNo: 1,
    name: '',
    startDate: '',
    endDate: '',
    isCurrent: false,
    active: true,
  },
  level: { code: '', nameTh: '', nameEn: '', levelNo: 1, sortOrder: 1, active: true },
  employee: {
    employeeCode: '',
    prefix: '',
    firstName: '',
    lastName: '',
    firstNameEn: '',
    lastNameEn: '',
    phone: '',
    email: '',
    position: '',
    department: '',
    hireDate: null,
    status: 'active',
    active: true,
    teachingRoles: [],
  },
  classroom: {
    code: '',
    name: '',
    academicYearId: '',
    gradeLevelId: '',
    homeroomTeacherId: null,
    capacity: 40,
    active: true,
  },
  subject: { code: '', nameTh: '', nameEn: '', description: '', credit: 1, active: true },
  course: {
    code: '',
    semesterId: '',
    subjectId: '',
    classroomId: '',
    gradingSchemeId: '',
    maxScore: 100,
    active: true,
    teachers: [],
  },
} satisfies { [K in AcademicKind]: AcademicData<K> }
export const academicTitles: Record<AcademicKind, string> = {
  year: 'ปีการศึกษา',
  semester: 'ภาคเรียน',
  level: 'ระดับชั้น',
  employee: 'บุคลากร',
  classroom: 'ห้องเรียน',
  subject: 'วิชา',
  course: 'รายวิชาที่เปิดสอน',
}
export function academicLabel(item: AcademicItem) {
  if (item.label) return item.label
  switch (item.kind) {
    case 'year':
    case 'semester':
    case 'classroom':
      return item.data.name
    case 'employee':
      return `${item.data.prefix}${item.data.firstName} ${item.data.lastName}`
    case 'level':
    case 'subject':
      return item.data.nameTh
    case 'course':
      return item.data.code
  }
}
export function academicCode(item: AcademicItem) {
  return 'code' in item.data
    ? item.data.code
    : item.kind === 'employee'
      ? item.data.employeeCode
      : item.kind === 'semester'
        ? String(item.data.termNo)
        : item.data.name
}
export function academicNote(item: AcademicItem) {
  switch (item.kind) {
    case 'year':
    case 'semester':
      return `${item.context ? `${item.context} / ` : ''}${item.data.startDate} — ${item.data.endDate}${item.data.isCurrent ? ' / ปัจจุบัน' : ''}`
    case 'level':
      return `ลำดับ ${item.data.levelNo}`
    case 'employee':
      return `${item.data.position || '—'} / ${item.data.teachingRoles.length ? 'ครู' : 'บุคลากร'}`
    case 'classroom':
      return `${item.context ?? ''} / รองรับ ${item.data.capacity} คน`
    case 'subject':
      return `${item.data.credit} หน่วยกิต`
    case 'course':
      return `${item.context ?? ''} / ${item.data.maxScore} คะแนน / ผู้สอน ${item.data.teachers.length} คน`
  }
}
