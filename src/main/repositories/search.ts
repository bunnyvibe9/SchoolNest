import { or, sql, type SQL } from 'drizzle-orm'
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core'
export function search(columns: (AnySQLiteColumn | SQL)[], value: string) {
  if (!value) return undefined
  const pattern = `%${value.replace(/[!%_]/g, '!$&')}%`
  return or(...columns.map((column) => sql`${column} LIKE ${pattern} ESCAPE '!'`))
}
