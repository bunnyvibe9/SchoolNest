import { resolve } from 'node:path'
import { randomBytes } from 'node:crypto'
import { openDatabase } from '../src/main/database/database'
import { SetupService } from '../src/main/services/setup.service'
import { SystemRepository } from '../src/main/repositories/system.repository'
async function main() {
  const database = openDatabase(
    resolve('.local/demo/school.db'),
    resolve('src/main/database/migrations'),
  )
  try {
    if (new SystemRepository(database.db).isInitialized())
      throw new Error('Demo database is already initialized; existing data was not changed.')
    const password = randomBytes(18).toString('base64url')
    await new SetupService(database.db).complete({
      school: {
        code: 'DEMO',
        nameTh: 'โรงเรียนสาธิตตัวอย่าง (ข้อมูลสาธิต)',
        nameEn: 'Demo School',
        address: '',
        phone: '',
        email: '',
      },
      academicYear: { name: '2569', startDate: '2026-05-01', endDate: '2027-04-30' },
      semester: {
        name: 'ภาคเรียนที่ 1',
        termNo: 1,
        startDate: '2026-05-01',
        endDate: '2026-10-31',
      },
      admin: { username: 'demo.admin', password },
    })
    console.log(
      `Demo school created in .local/demo. Username: demo.admin\nOne-time generated development password: ${password}\nThis seed currently creates setup data only.`,
    )
  } finally {
    database.close()
  }
}
main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Demo seed failed')
  process.exitCode = 1
})
