import { randomBytes } from 'node:crypto'
import type { LoginInput } from '../../shared/schemas/setup'
import type { SessionUser } from '../../shared/types/api'
import type { PermissionCode, Scope } from '../../shared/permissions'
import { AuthRepository } from '../repositories/auth.repository'
import { AppError } from '../utils/errors'
import { hashPassword, verifyPassword } from '../utils/password'

export class AuthService {
  private sessions = new Map<number, { userId: string; lastActivity: number }>()
  private failureCount = 0
  private blockedUntil = 0
  private loginPending = false
  private dummyHash = hashPassword(randomBytes(32).toString('hex'))
  constructor(
    private readonly repository: AuthRepository,
    private readonly now = Date.now,
  ) {}
  async login(senderId: number, input: LoginInput): Promise<SessionUser> {
    if (this.loginPending || this.now() < this.blockedUntil)
      throw new AppError('FORBIDDEN', 'กรุณารอสักครู่ก่อนเข้าสู่ระบบอีกครั้ง')
    this.loginPending = true
    try {
      const user = this.repository.findByUsername(input.username)
      const valid = await verifyPassword(
        input.password,
        user?.passwordHash ?? (await this.dummyHash),
      )
      const currentUser = user ? this.repository.findById(user.id) : undefined
      if (!currentUser?.active || !valid || currentUser.passwordHash !== user?.passwordHash) {
        this.failureCount++
        this.blockedUntil =
          this.now() + Math.min(60_000, 1000 * 2 ** Math.min(this.failureCount - 1, 6))
        throw new AppError('UNAUTHENTICATED', 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง')
      }
      this.failureCount = 0
      this.blockedUntil = 0
      this.repository.recordLogin(currentUser.id)
      this.sessions.set(senderId, { userId: currentUser.id, lastActivity: this.now() })
      return this.requireUser(senderId)
    } finally {
      this.loginPending = false
    }
  }
  current(senderId: number): SessionUser | null {
    const session = this.sessions.get(senderId)
    if (!session) return null
    if (this.now() - session.lastActivity > 30 * 60_000) {
      this.logout(senderId)
      return null
    }
    const user = this.repository.findById(session.userId)
    if (!user?.active) {
      this.logout(senderId)
      return null
    }
    session.lastActivity = this.now()
    return {
      id: user.id,
      username: user.username,
      schoolId: user.schoolId,
      permissions: [...new Set(this.repository.grants(user.id).map((grant) => grant.code))],
    }
  }
  requireUser(senderId: number) {
    const user = this.current(senderId)
    if (!user) throw new AppError('UNAUTHENTICATED', 'กรุณาเข้าสู่ระบบอีกครั้ง')
    return user
  }
  authorize(
    senderId: number,
    permission: PermissionCode,
    supportedScopes: Scope[] = ['school'],
  ): { user: SessionUser; scopes: Scope[] } {
    const user = this.requireUser(senderId)
    const scopes = this.repository
      .grants(user.id)
      .filter((grant) => grant.code === permission && supportedScopes.includes(grant.scope))
      .map((grant) => grant.scope)
    if (!scopes.length) throw new AppError('FORBIDDEN', 'คุณไม่มีสิทธิ์ทำรายการนี้')
    return { user, scopes }
  }
  canGrant(senderId: number, code: PermissionCode, scope: Scope): boolean {
    const user = this.requireUser(senderId)
    return this.repository
      .grants(user.id)
      .some((grant) => grant.code === code && (grant.scope === 'school' || grant.scope === scope))
  }
  invalidateUser(userId: string) {
    for (const [senderId, session] of this.sessions)
      if (session.userId === userId) this.sessions.delete(senderId)
  }
  logout(senderId: number) {
    this.sessions.delete(senderId)
  }
  clear() {
    this.sessions.clear()
  }
}
