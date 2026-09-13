import { expect, it } from 'vitest'
import { scryptSync } from 'node:crypto'
import { hashPassword, verifyPassword } from '../src/main/utils/password'
it('keeps pre-worker scrypt hashes and non-ASCII passwords compatible in both directions', async () => {
  const password = 'รหัสทดสอบ-only-🧪',
    salt = Buffer.alloc(16, 7)
  const expected = scryptSync(password, salt, 64, {
    N: 32768,
    r: 8,
    p: 3,
    maxmem: 64 * 1024 * 1024,
  })
  const old = `scrypt$32768$8$3$${salt.toString('hex')}$${expected.toString('hex')}`
  expect(await verifyPassword(password, old)).toBe(true)
  expect(await verifyPassword('wrong', old)).toBe(false)
  const generated = await hashPassword(password),
    parts = generated.split('$')
  expect(parts.slice(0, 4)).toEqual(['scrypt', '32768', '8', '3'])
  expect(parts[5]).toBe(
    scryptSync(password, Buffer.from(parts[4]!, 'hex'), 64, {
      N: 32768,
      r: 8,
      p: 3,
      maxmem: 64 * 1024 * 1024,
    }).toString('hex'),
  )
})
