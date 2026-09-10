import { ipcRenderer } from 'electron'
import type { SchoolApi } from '../shared/types/api'

// Each exposed function has a fixed channel; renderer never chooses an IPC channel.
export const schoolApi: SchoolApi = {
  system: { status: () => ipcRenderer.invoke('system:status') },
  setup: { complete: (data) => ipcRenderer.invoke('setup:complete', data) },
  school: {
    get: () => ipcRenderer.invoke('school:get'),
    update: (data) => ipcRenderer.invoke('school:update', data),
  },
  users: {
    findAll: (data) => ipcRenderer.invoke('user:list', data),
    create: (data) => ipcRenderer.invoke('user:create', data),
    update: (data) => ipcRenderer.invoke('user:update', data),
    resetPassword: (data) => ipcRenderer.invoke('user:reset-password', data),
  },
  roles: {
    findAll: () => ipcRenderer.invoke('role:list'),
    save: (data) => ipcRenderer.invoke('role:save', data),
  },
  auth: {
    login: (data) => ipcRenderer.invoke('auth:login', data),
    current: () => ipcRenderer.invoke('auth:current'),
    logout: () => ipcRenderer.invoke('auth:logout'),
  },
}
