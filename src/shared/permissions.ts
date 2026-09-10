export const permissionCatalog = {
  'dashboard.read': 'ดูภาพรวม',
  'school.read': 'ดูข้อมูลโรงเรียน',
  'school.manage': 'จัดการโรงเรียน',
  'academic.read': 'ดูโครงสร้างการเรียน',
  'academic.manage': 'จัดการโครงสร้างการเรียน',
  'student.read': 'ดูนักเรียน',
  'student.create': 'เพิ่มนักเรียน',
  'student.update': 'แก้ไขนักเรียน',
  'student.delete': 'เก็บนักเรียนเข้าประวัติ',
  'student.export': 'ส่งออกนักเรียน',
  'student.import': 'นำเข้านักเรียน',
  'employee.read': 'ดูบุคลากร',
  'employee.manage': 'จัดการบุคลากร',
  'attendance.read': 'ดูการเข้าเรียน',
  'attendance.manage': 'บันทึกการเข้าเรียน',
  'attendance.export': 'ส่งออกการเข้าเรียน',
  'grade.read': 'ดูผลการเรียน',
  'grade.manage': 'จัดการผลการเรียน',
  'grade.export': 'ส่งออกผลการเรียน',
  'billing.read': 'ดูการเงิน',
  'billing.manage': 'จัดการการเงิน',
  'billing.export': 'ส่งออกการเงิน',
  'user.manage': 'จัดการผู้ใช้',
  'role.manage': 'จัดการสิทธิ์',
  'security.manage': 'จัดการผู้ดูแลสูงสุด',
  'settings.manage': 'จัดการตั้งค่า',
  'backup.create': 'สำรองข้อมูล',
  'backup.restore': 'กู้คืนข้อมูล',
  'audit.read': 'ดูประวัติการเปลี่ยนแปลง',
} as const
export type PermissionCode = keyof typeof permissionCatalog
export type Scope = 'school' | 'assigned' | 'own'
export const defaultRoles = [
  'super_admin',
  'admin',
  'director',
  'academic',
  'finance',
  'teacher',
  'homeroom_teacher',
  'student',
  'parent',
  'librarian',
  'hr',
] as const
export type RoleCode = (typeof defaultRoles)[number]
export function defaultGrants(role: RoleCode): { code: PermissionCode; scope: Scope }[] {
  const all = Object.keys(permissionCatalog) as PermissionCode[]
  const school = (codes: PermissionCode[]) =>
    codes.map((code) => ({ code, scope: 'school' as const }))
  if (role === 'super_admin') return school(all)
  if (role === 'admin')
    return school(
      all.filter((code) => !['security.manage', 'role.manage', 'backup.restore'].includes(code)),
    )
  if (role === 'director')
    return school(all.filter((code) => code.endsWith('.read') || code.endsWith('.export')))
  if (role === 'academic')
    return school(
      all.filter((code) => /^(dashboard|academic|student|attendance|grade)\./.test(code)),
    )
  if (role === 'finance')
    return school([
      'dashboard.read',
      'student.read',
      'billing.read',
      'billing.manage',
      'billing.export',
    ])
  if (role === 'hr') return school(['employee.read', 'employee.manage'])
  if (role === 'teacher')
    return (
      [
        'academic.read',
        'student.read',
        'attendance.read',
        'attendance.manage',
        'grade.read',
        'grade.manage',
      ] as PermissionCode[]
    ).map((code) => ({ code, scope: 'assigned' }))
  if (role === 'homeroom_teacher')
    return (['student.read', 'attendance.read', 'attendance.manage'] as PermissionCode[]).map(
      (code) => ({ code, scope: 'assigned' }),
    )
  return []
}
