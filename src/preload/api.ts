import { ipcRenderer } from 'electron'
import type { SchoolApi } from '../shared/types/api'

// Each exposed function has a fixed channel; renderer never chooses an IPC channel.
export const schoolApi: SchoolApi = {
  payments: {
    list: (input) => ipcRenderer.invoke('payment:list', input),
    get: (id) => ipcRenderer.invoke('payment:get', { id }),
    create: (input) => ipcRenderer.invoke('payment:create', input),
    cancel: (input) => ipcRenderer.invoke('payment:cancel', input),
  },
  billing: {
    drafts: (input) => ipcRenderer.invoke('billing:drafts', input),
    getDraft: (id) => ipcRenderer.invoke('billing:get-draft', { id }),
    saveDraft: (input) => ipcRenderer.invoke('billing:save-draft', input),
    cancelDraft: (input) => ipcRenderer.invoke('billing:cancel-draft', input),
    fees: (input) => ipcRenderer.invoke('billing:fees', input),
    saveFee: (input) => ipcRenderer.invoke('billing:save-fee', input),
    students: (input) => ipcRenderer.invoke('billing:students', input),
    list: (input) => ipcRenderer.invoke('billing:list', input),
    get: (id) => ipcRenderer.invoke('billing:get', { id }),
    preview: (input) => ipcRenderer.invoke('billing:preview', input),
    issue: (input) => ipcRenderer.invoke('billing:issue', input),
    cancel: (input) => ipcRenderer.invoke('billing:cancel', input),
  },
  grading: {
    list: (input) => ipcRenderer.invoke('grading:list', input),
    get: (id) => ipcRenderer.invoke('grading:get', { id }),
    save: (input) => ipcRenderer.invoke('grading:save', input),
  },
  scores: {
    studentHistory: (input) => ipcRenderer.invoke('grade:student-history', input),
    book: (id) => ipcRenderer.invoke('scores:book', { id }),
    get: (id) => ipcRenderer.invoke('scores:get', { id }),
    create: (data) => ipcRenderer.invoke('scores:create', data),
    save: (data) => ipcRenderer.invoke('scores:save', data),
    cancel: (data) => ipcRenderer.invoke('scores:cancel', data),
    preview: (id) => ipcRenderer.invoke('grade:preview', { id }),
    finalize: (data) => ipcRenderer.invoke('grade:finalize', data),
    revision: (id) => ipcRenderer.invoke('grade:revision', { id }),
    reopen: (data) => ipcRenderer.invoke('grade:reopen', data),
  },
  assessments: {
    findAll: (data) => ipcRenderer.invoke('assessment:list', data),
    findById: (id) => ipcRenderer.invoke('assessment:get', { id }),
    save: (data) => ipcRenderer.invoke('assessment:save', data),
  },
  attendance: {
    history: (input) => ipcRenderer.invoke('attendance:history', input),
    courses: (input) => ipcRenderer.invoke('attendance:courses', input),
    findAll: (data) => ipcRenderer.invoke('attendance:list', data),
    slots: (data) => ipcRenderer.invoke('attendance:slots', data),
    findById: (id) => ipcRenderer.invoke('attendance:get', { id }),
    create: (data) => ipcRenderer.invoke('attendance:create', data),
    save: (data) => ipcRenderer.invoke('attendance:save', data),
    transition: (data) => ipcRenderer.invoke('attendance:transition', data),
  },
  timetable: {
    exceptions: (input) => ipcRenderer.invoke('timetable:exceptions', input),
    saveException: (input) => ipcRenderer.invoke('timetable:save-exception', input),
    findAll: (data) => ipcRenderer.invoke('timetable:list', data),
    findById: (id) => ipcRenderer.invoke('timetable:get', { id }),
    save: (data) => ipcRenderer.invoke('timetable:save', data),
  },
  students: {
    updateGuardian: (data) => ipcRenderer.invoke('guardian:update', data),
    findAll: (data) => ipcRenderer.invoke('student:list', data),
    findById: (id) => ipcRenderer.invoke('student:get', { id }),
    save: (data) => ipcRenderer.invoke('student:save', data),
    guardianReferences: (data) => ipcRenderer.invoke('guardian:references', data),
  },
  enrollments: {
    create: (data) => ipcRenderer.invoke('enrollment:create', data),
    transfer: (data) => ipcRenderer.invoke('enrollment:transfer', data),
    end: (data) => ipcRenderer.invoke('enrollment:end', data),
  },
  academics: {
    year: {
      findAll: (data) => ipcRenderer.invoke('year:list', data),
      findById: (id) => ipcRenderer.invoke('year:get', { id }),
      save: (data) => ipcRenderer.invoke('year:save', data),
    },
    semester: {
      findAll: (data) => ipcRenderer.invoke('semester:list', data),
      findById: (id) => ipcRenderer.invoke('semester:get', { id }),
      save: (data) => ipcRenderer.invoke('semester:save', data),
    },
    level: {
      findAll: (data) => ipcRenderer.invoke('level:list', data),
      findById: (id) => ipcRenderer.invoke('level:get', { id }),
      save: (data) => ipcRenderer.invoke('level:save', data),
    },
    employee: {
      findAll: (data) => ipcRenderer.invoke('employee:list', data),
      findById: (id) => ipcRenderer.invoke('employee:get', { id }),
      save: (data) => ipcRenderer.invoke('employee:save', data),
    },
    classroom: {
      findAll: (data) => ipcRenderer.invoke('classroom:list', data),
      findById: (id) => ipcRenderer.invoke('classroom:get', { id }),
      save: (data) => ipcRenderer.invoke('classroom:save', data),
    },
    subject: {
      findAll: (data) => ipcRenderer.invoke('subject:list', data),
      findById: (id) => ipcRenderer.invoke('subject:get', { id }),
      save: (data) => ipcRenderer.invoke('subject:save', data),
    },
    course: {
      findAll: (data) => ipcRenderer.invoke('course:list', data),
      findById: (id) => ipcRenderer.invoke('course:get', { id }),
      save: (data) => ipcRenderer.invoke('course:save', data),
    },
    references: (data) => ipcRenderer.invoke('academic:references', data),
    reference: (kind, id) => ipcRenderer.invoke('academic:reference', { kind, id }),
    gradingSchemes: () => ipcRenderer.invoke('academic:grading-schemes'),
  },
  system: { status: () => ipcRenderer.invoke('system:status') },
  setup: { complete: (data) => ipcRenderer.invoke('setup:complete', data) },
  school: {
    get: () => ipcRenderer.invoke('school:get'),
    update: (data) => ipcRenderer.invoke('school:update', data),
  },
  users: {
    profileReferences: (data) => ipcRenderer.invoke('user:profile-references', data),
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
