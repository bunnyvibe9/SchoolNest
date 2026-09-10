import { ipcRenderer } from 'electron'
import type { SchoolApi } from '../shared/types/api'

// Each exposed function has a fixed channel; renderer never chooses an IPC channel.
export const schoolApi: SchoolApi = {
  system: { status: () => ipcRenderer.invoke('system:status') },
  setup: { complete: (data) => ipcRenderer.invoke('setup:complete', data) },
  auth: {
    login: (data) => ipcRenderer.invoke('auth:login', data),
    current: () => ipcRenderer.invoke('auth:current'),
    logout: () => ipcRenderer.invoke('auth:logout'),
  },
}
