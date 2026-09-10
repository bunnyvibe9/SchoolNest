import { resolve, join } from 'node:path'
import { openDatabase } from '../src/main/database/database'
import { backupBeforeMigration } from '../src/main/database/prepare'
async function main() {
  const filename = resolve('.local/development/school.db')
  const migrations = resolve('src/main/database/migrations')
  await backupBeforeMigration(filename, migrations, join('.local/development', 'backups'))
  const database = openDatabase(filename, migrations)
  database.close()
  console.log('Development database migrations applied. Close the app before running this command.')
}
main().catch(() => {
  console.error('Migration failed; inspect the development database and migration files.')
  process.exitCode = 1
})
