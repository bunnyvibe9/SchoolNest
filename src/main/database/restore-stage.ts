import Database from 'better-sqlite3'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { createHash, randomUUID } from 'node:crypto'
import {
  chmodSync,
  copyFileSync,
  createReadStream,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { openDatabase } from './database'
import { finalizeSnapshot } from './backup'
import { passwordHashPattern } from '../utils/password'
import { z } from 'zod'
import { usernameSchema } from '../../shared/schemas/setup'

export function restoreFolder(root: string, id: string) {
  return join(root, '.restore', z.uuid().parse(id))
}
export async function fileDigest(filename: string) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(filename)) hash.update(chunk)
  return hash.digest('hex')
}
function reject(code: string): never {
  throw Object.assign(new Error(code), { code })
}
function catalog(db: Database.Database) {
  const limits = db
    .prepare('SELECT count(*) AS count, coalesce(sum(length(sql)),0) AS bytes FROM sqlite_schema')
    .get() as { count: number; bytes: number }
  if (limits.count > 1000 || limits.bytes > 1024 * 1024) reject('RESTORE_SCHEMA_LIMIT')
  return db
    .prepare('SELECT type,name,tbl_name,sql FROM sqlite_schema ORDER BY type,name')
    .all() as { type: string; name: string; tbl_name: string; sql: string | null }[]
}
function assertSameSchema(candidate: Database.Database, reference: Database.Database) {
  if (JSON.stringify(catalog(candidate)) !== JSON.stringify(catalog(reference)))
    reject('RESTORE_SCHEMA_MISMATCH')
}
function initializedAdmin(db: Database.Database, schoolId: string) {
  if (
    (
      db.prepare("SELECT value FROM app_setting WHERE key='setup.completed'").get() as
        { value: string } | undefined
    )?.value !== 'true'
  )
    reject('RESTORE_NOT_INITIALIZED')
  const admins = db
    .prepare(
      `SELECT DISTINCT u.id, u.username, r.id AS roleId, u.password_hash AS hash FROM app_user u
    JOIN user_role ur ON ur.user_id=u.id JOIN role r ON r.id=ur.role_id
    WHERE u.school_id=? AND r.school_id=? AND u.active=1 AND r.code='super_admin'
    AND (SELECT count(*) FROM role_permission rp WHERE rp.role_id=r.id AND rp.scope='school'
      AND rp.permission_code IN ('security.manage','user.manage','role.manage','backup.restore'))=4`,
    )
    .all(schoolId, schoolId) as { id: unknown; username: unknown; roleId: unknown; hash: unknown }[]
  if (
    !admins.some(
      (row) =>
        z.uuid().safeParse(row.id).success &&
        z.uuid().safeParse(row.roleId).success &&
        usernameSchema.safeParse(row.username).success &&
        typeof row.hash === 'string' &&
        passwordHashPattern.test(row.hash),
    )
  )
    reject('RESTORE_NO_USABLE_ADMIN')
}
export interface StagedRestore {
  id: string
  schoolId: string
  digest: string
  sourceMigrations: number
  migrations: number
}

// ponytail: SQLite validation is synchronous; move staging to a utility process if large backups stall Main.
/** Prepares only a private copy. It never migrates or replaces the selected/original database. */
export async function stageRestore(
  sourceFile: string,
  root: string,
  migrationsFolder: string,
  schoolId: string,
): Promise<StagedRestore> {
  z.uuid().parse(schoolId)
  const id = randomUUID(),
    folder = restoreFolder(root, id),
    candidateFile = join(folder, 'candidate.db')
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  let source: Database.Database | undefined, candidate: Database.Database | undefined
  let reference: ReturnType<typeof openDatabase> | undefined
  const referenceFolder = join(folder, 'reference'),
    subset = join(referenceFolder, 'migrations')
  try {
    source = new Database(sourceFile, { readonly: true, fileMustExist: true })
    // SQLite's online API includes committed WAL pages; never copy just the source .db file.
    await source.backup(candidateFile)
    source.close()
    source = undefined
    chmodSync(candidateFile, 0o600)
    const migrations = readMigrationFiles({ migrationsFolder })
    const journal = JSON.parse(
      readFileSync(join(migrationsFolder, 'meta/_journal.json'), 'utf8'),
    ) as { entries: { tag: string }[] }
    if (!migrations.length || migrations.length !== journal.entries.length)
      reject('RESTORE_MIGRATIONS_INVALID')
    mkdirSync(join(subset, 'meta'), { recursive: true, mode: 0o700 })
    for (const entry of journal.entries)
      copyFileSync(join(migrationsFolder, `${entry.tag}.sql`), join(subset, `${entry.tag}.sql`))
    const buildReference = (count: number) => {
      reference?.close()
      reference = undefined
      writeFileSync(
        join(subset, 'meta/_journal.json'),
        JSON.stringify({ ...journal, entries: journal.entries.slice(0, count) }),
        { mode: 0o600 },
      )
      reference = openDatabase(join(referenceFolder, 'schema.db'), subset)
      return reference.sqlite
    }
    const first = buildReference(1)
    candidate = new Database(candidateFile, { readonly: true, fileMustExist: true })
    candidate.pragma('trusted_schema=OFF')
    const schema = catalog(candidate),
      migrationTable = catalog(first).find((row) => row.name === '__drizzle_migrations')
    if (
      JSON.stringify(schema.find((row) => row.name === '__drizzle_migrations')) !==
      JSON.stringify(migrationTable)
    )
      reject('RESTORE_MIGRATION_TABLE_INVALID')
    const applied = candidate
      .prepare('SELECT hash,created_at FROM __drizzle_migrations ORDER BY created_at LIMIT ?')
      .all(migrations.length + 1) as { hash: string; created_at: number }[]
    if (
      !applied.length ||
      applied.length > migrations.length ||
      applied.some(
        (row, index) =>
          row.hash !== migrations[index]?.hash ||
          row.created_at !== migrations[index]?.folderMillis,
      )
    )
      reject('RESTORE_MIGRATION_HISTORY_INVALID')
    assertSameSchema(candidate, buildReference(applied.length))
    candidate.close()
    candidate = undefined
    // Integrity/CHECK evaluation happens only after accepting the exact committed schema.
    finalizeSnapshot(candidateFile, schoolId)
    const upgraded = openDatabase(candidateFile, migrationsFolder)
    try {
      assertSameSchema(upgraded.sqlite, buildReference(migrations.length))
      initializedAdmin(upgraded.sqlite, schoolId)
    } finally {
      upgraded.close()
    }
    finalizeSnapshot(candidateFile, schoolId)
    reference?.close()
    reference = undefined
    rmSync(referenceFolder, { recursive: true, force: true })
    return {
      id,
      schoolId,
      digest: await fileDigest(candidateFile),
      sourceMigrations: applied.length,
      migrations: migrations.length,
    }
  } catch (error) {
    source?.close()
    candidate?.close()
    reference?.close()
    rmSync(folder, { recursive: true, force: true })
    throw error
  }
}
