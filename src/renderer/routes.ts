import type { PermissionCode } from '../shared/permissions'
import type { AcademicKind } from '../shared/schemas/academic'
export function routeAllowed(
  route: { permission: PermissionCode; permissions?: PermissionCode[] },
  grants: string[],
) {
  return (route.permissions ?? [route.permission]).some((permission) => grants.includes(permission))
}
export const routes = [
  {
    path: '/dashboard',
    label: 'ภาพรวมโรงเรียน',
    permission: 'dashboard.read',
    manage: 'dashboard.read',
    load: () => import('./pages/Dashboard.svelte'),
  },
  {
    path: '/students',
    label: 'นักเรียน',
    permission: 'student.read',
    manage: 'student.update',
    load: () => import('./pages/Students.svelte'),
  },
  {
    path: '/academic-years',
    label: 'ปีการศึกษา',
    permission: 'academic.read',
    manage: 'academic.manage',
    academicKind: 'year',
    load: () => import('./pages/AcademicRecords.svelte'),
  },
  {
    path: '/semesters',
    label: 'ภาคเรียน',
    permission: 'academic.read',
    manage: 'academic.manage',
    academicKind: 'semester',
    load: () => import('./pages/AcademicRecords.svelte'),
  },
  {
    path: '/grade-levels',
    label: 'ระดับชั้น',
    permission: 'academic.read',
    manage: 'academic.manage',
    academicKind: 'level',
    load: () => import('./pages/AcademicRecords.svelte'),
  },
  {
    path: '/employees',
    label: 'บุคลากร',
    permission: 'employee.read',
    manage: 'employee.manage',
    academicKind: 'employee',
    load: () => import('./pages/AcademicRecords.svelte'),
  },
  {
    path: '/teachers',
    label: 'ครู',
    permission: 'employee.read',
    manage: 'employee.manage',
    academicKind: 'employee',
    teachersOnly: true,
    load: () => import('./pages/AcademicRecords.svelte'),
  },
  {
    path: '/classrooms',
    label: 'ห้องเรียน',
    permission: 'academic.read',
    manage: 'academic.manage',
    academicKind: 'classroom',
    load: () => import('./pages/AcademicRecords.svelte'),
  },
  {
    path: '/subjects',
    label: 'วิชา',
    permission: 'academic.read',
    manage: 'academic.manage',
    academicKind: 'subject',
    load: () => import('./pages/AcademicRecords.svelte'),
  },
  {
    path: '/courses',
    label: 'รายวิชาที่เปิดสอน',
    permission: 'academic.read',
    manage: 'academic.manage',
    academicKind: 'course',
    load: () => import('./pages/AcademicRecords.svelte'),
  },
  {
    path: '/grading-schemes',
    label: 'เกณฑ์การให้เกรด',
    permission: 'academic.manage',
    manage: 'academic.manage',
    load: () => import('./pages/GradingSchemes.svelte'),
  },
  {
    path: '/grades',
    label: 'คะแนนและผลการเรียน',
    permission: 'grade.read',
    manage: 'grade.manage',
    load: () => import('./pages/Grades.svelte'),
  },
  {
    path: '/assessments',
    label: 'รายการประเมิน',
    permission: 'grade.read',
    manage: 'grade.manage',
    load: () => import('./pages/Assessments.svelte'),
  },
  {
    path: '/attendance',
    label: 'การเข้าเรียน',
    permission: 'attendance.read',
    manage: 'attendance.manage',
    load: () => import('./pages/Attendance.svelte'),
  },
  {
    path: '/timetable',
    label: 'ตารางเรียน',
    permission: 'academic.read',
    manage: 'academic.manage',
    load: () => import('./pages/Timetable.svelte'),
  },
  {
    path: '/invoices',
    label: 'ใบแจ้งหนี้',
    permission: 'billing.read',
    manage: 'billing.manage',
    load: () => import('./pages/Invoices.svelte'),
  },
  {
    path: '/invoice-drafts',
    label: 'ร่างใบแจ้งหนี้',
    permission: 'billing.read',
    manage: 'billing.manage',
    load: () => import('./pages/InvoiceDrafts.svelte'),
  },
  {
    path: '/payments',
    label: 'การรับชำระ',
    permission: 'billing.read',
    manage: 'billing.manage',
    load: () => import('./pages/Payments.svelte'),
  },
  {
    path: '/finance-report',
    label: 'รายงานการเงิน',
    permission: 'billing.read',
    manage: 'billing.read',
    load: () => import('./pages/FinanceReport.svelte'),
  },
  {
    path: '/fee-types',
    label: 'ประเภทค่าธรรมเนียม',
    permission: 'billing.read',
    manage: 'billing.manage',
    load: () => import('./pages/FeeTypes.svelte'),
  },
  {
    path: '/exports',
    label: 'ส่งออกข้อมูล',
    permission: 'student.export',
    permissions: ['student.export', 'attendance.export', 'grade.export', 'billing.export'],
    manage: 'student.export',
    load: () => import('./pages/Exports.svelte'),
  },
  {
    path: '/student-import',
    label: 'นำเข้านักเรียน',
    permission: 'student.import',
    manage: 'student.create',
    load: () => import('./pages/StudentImport.svelte'),
  },
  {
    path: '/backups',
    label: 'สำรองข้อมูล',
    permission: 'backup.create',
    manage: 'backup.create',
    load: () => import('./pages/Backups.svelte'),
  },
  {
    path: '/restore',
    label: 'กู้คืนข้อมูล',
    permission: 'backup.restore',
    manage: 'backup.restore',
    load: () => import('./pages/Restore.svelte'),
  },
  {
    path: '/audit',
    label: 'ประวัติการเปลี่ยนแปลง',
    permission: 'audit.read',
    manage: 'audit.read',
    load: () => import('./pages/Audit.svelte'),
  },
  {
    path: '/settings',
    label: 'ข้อมูลโรงเรียน',
    permission: 'school.read',
    manage: 'school.manage',
    load: () => import('./pages/SchoolSettings.svelte'),
  },
  {
    path: '/users',
    label: 'ผู้ใช้งาน',
    permission: 'user.manage',
    manage: 'user.manage',
    load: () => import('./pages/Users.svelte'),
  },
  {
    path: '/roles',
    label: 'บทบาทและสิทธิ์',
    permission: 'role.manage',
    manage: 'role.manage',
    load: () => import('./pages/Roles.svelte'),
  },
] satisfies {
  path: string
  label: string
  permission: PermissionCode
  permissions?: PermissionCode[]
  manage: PermissionCode
  academicKind?: AcademicKind
  teachersOnly?: boolean
  load: () => Promise<unknown>
}[]
