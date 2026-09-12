import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
const parameters = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }
function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password, salt, 64, parameters, (error, key) => (error ? reject(error) : resolve(key))),
  )
}
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  const key = await derive(password, salt)
  return `scrypt$32768$8$3$${salt.toString('hex')}$${key.toString('hex')}`
}
export const passwordHashPattern = /^scrypt\$32768\$8\$3\$([a-f0-9]{32})\$([a-f0-9]{128})$/
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  const match = passwordHashPattern.exec(hash)
  if (!match?.[1] || !match[2]) return false
  const derived = await derive(password, Buffer.from(match[1], 'hex'))
  return timingSafeEqual(derived, Buffer.from(match[2], 'hex'))
}
