import { expect, it, vi } from 'vitest'
const password = vi.hoisted(() => ({ hashPassword: vi.fn(), verifyPassword: vi.fn() }))
vi.mock('../src/main/utils/password', () => password)
import { AuthService } from '../src/main/services/auth.service'
import type { AuthRepository } from '../src/main/repositories/auth.repository'
it('observes background dummy failure and regenerates it for an unknown-user check', async () => {
  password.hashPassword
    .mockRejectedValueOnce(Error('synthetic worker failure'))
    .mockResolvedValue('dummy')
  password.verifyPassword.mockResolvedValue(false)
  const auth = new AuthService({ findByUsername: () => undefined } as unknown as AuthRepository)
  await new Promise((resolve) => setImmediate(resolve))
  await expect(
    auth.login(1, { username: 'unknown', password: 'synthetic' }),
  ).rejects.toHaveProperty('code', 'UNAUTHENTICATED')
  expect(password.hashPassword).toHaveBeenCalledTimes(2)
  expect(password.verifyPassword).toHaveBeenCalledWith('synthetic', 'dummy')
})
