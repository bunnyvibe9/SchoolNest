import type { PermissionCode } from '../shared/permissions'
export const routes = [
  {
    path: '/settings',
    label: 'ข้อมูลโรงเรียน',
    permission: 'school.read',
    load: () => import('./pages/SchoolSettings.svelte'),
  },
  {
    path: '/users',
    label: 'ผู้ใช้งาน',
    permission: 'user.manage',
    load: () => import('./pages/Users.svelte'),
  },
  {
    path: '/roles',
    label: 'บทบาทและสิทธิ์',
    permission: 'role.manage',
    load: () => import('./pages/Roles.svelte'),
  },
] satisfies {
  path: string
  label: string
  permission: PermissionCode
  load: () => Promise<unknown>
}[]
