export interface BackupFile {
  fileName: string
  kind: 'automatic' | 'manual' | 'pre-migration'
  createdAt: string
  bytes: number
}
export interface BackupStatus {
  busy: boolean
  files: BackupFile[]
  total: number
  automaticError: boolean
  retentionError: boolean
}
