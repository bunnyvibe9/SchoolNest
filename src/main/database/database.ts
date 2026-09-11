import * as invoiceDrafts from './schema/invoice-draft'
import * as payments from './schema/payment'
import * as billing from './schema/billing'
import * as scores from './schema/scores'
import * as assessments from './schema/assessment'
import * as attendance from './schema/attendance'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { chmodSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import * as school from './schema/school'
import * as academic from './schema/academic'
import * as auth from './schema/auth'
import * as teaching from './schema/teaching'
import * as employees from './schema/employee'
import * as grade from './schema/grade'
import * as profiles from './schema/profile'
import * as timetables from './schema/timetable'
import * as students from './schema/student'

export function openDatabase(filename: string, migrationsFolder: string) {
  mkdirSync(dirname(filename), { recursive: true, mode: 0o700 })
  const sqlite = new Database(filename)
  try {
    chmodSync(filename, 0o600)
    sqlite.pragma('foreign_keys = ON')
    sqlite.pragma('journal_mode = WAL')
    sqlite.pragma('busy_timeout = 5000')
    sqlite.pragma('synchronous = NORMAL')
    const db = drizzle(sqlite, {
      schema: {
        ...school,
        ...academic,
        ...auth,
        ...teaching,
        ...employees,
        ...grade,
        ...profiles,
        ...students,
        ...timetables,
        ...attendance,
        ...assessments,
        ...scores,
        ...billing,
        ...payments,
        ...invoiceDrafts,
      },
    })
    migrate(db, { migrationsFolder })
    return { db, sqlite, close: () => sqlite.close() }
  } catch (error) {
    sqlite.close()
    throw error
  }
}
export type SchoolDatabase = Omit<ReturnType<typeof openDatabase>['db'], '$client'>
