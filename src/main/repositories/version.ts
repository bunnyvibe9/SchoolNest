import { sql } from 'drizzle-orm'
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core'
export function nextVersion(column: AnySQLiteColumn) {
  return sql`strftime('%Y-%m-%dT%H:%M:%fZ', max(${column}, ${new Date().toISOString()}), '+0.001 seconds')`
}
