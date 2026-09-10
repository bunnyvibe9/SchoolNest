import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import * as school from './schema/school'
import * as academic from './schema/academic'
import * as auth from './schema/auth'

export function openDatabase(filename: string, migrationsFolder: string) {
  mkdirSync(dirname(filename), { recursive: true })
  const sqlite = new Database(filename)
  try {
    sqlite.pragma('foreign_keys = ON')
    sqlite.pragma('journal_mode = WAL')
    sqlite.pragma('busy_timeout = 5000')
    sqlite.pragma('synchronous = NORMAL')
    const db = drizzle(sqlite, { schema: { ...school, ...academic, ...auth } })
    migrate(db, { migrationsFolder })
    return { db, sqlite, close: () => sqlite.close() }
  } catch (error) {
    sqlite.close()
    throw error
  }
}
export type SchoolDatabase = Omit<ReturnType<typeof openDatabase>['db'], '$client'>
