import { describe, expect, it, vi } from 'vitest'
import { resolve, join } from 'node:path'
vi.mock('electron', () => ({ ipcMain: {}, net: {}, protocol: {} }))
import { rendererFile, windowSecurity } from '../src/main/security'
import { trustedFrame } from '../src/main/ipc/register'
import { publicError } from '../src/main/utils/errors'
import { defaultGrants } from '../src/shared/permissions'

describe('security boundaries', () => {
  it('keeps sandbox, isolation and Node boundaries explicit', () => {
    expect(windowSecurity).toEqual({
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    })
  })
  it('validates origins without prefix matching', () => {
    expect(trustedFrame('app://school/index.html', 'app://school')).toBe(true)
    for (const url of [
      'app://school.attacker/index.html',
      'app://user@school/index.html',
      'file:///index.html',
      'garbage',
    ])
      expect(trustedFrame(url, 'app://school')).toBe(false)
    expect(trustedFrame('http://127.0.0.1:5173/', 'http://127.0.0.1:5173')).toBe(true)
    expect(trustedFrame('http://127.0.0.1:9999/', 'http://127.0.0.1:5173')).toBe(false)
  })
  it('does not serve paths outside the renderer root', () => {
    const root = resolve('out/renderer')
    expect(rendererFile(root, 'app://school/assets/app.js')).toBe(join(root, 'assets/app.js'))
    for (const url of [
      'app://school/%2e%2e%2fsecrets',
      'app://school/%5c..%5csecrets',
      'app://school/%00',
      'app://attacker/index.html',
      'file:///etc/passwd',
    ])
      expect(rendererFile(root, url)).toBeNull()
  })
  it('does not leak SQL or credentials in public errors', () => {
    const error = Object.assign(new Error('secret table SQL password'), {
      code: 'SQLITE_CONSTRAINT_UNIQUE',
    })
    expect(JSON.stringify(publicError(error))).not.toMatch(/secret|SQL|password/)
    expect(publicError(error)).toMatchObject({ success: false, error: { code: 'CONFLICT' } })
  })
  it('reserves portal roles and scopes teacher grants', () => {
    expect(defaultGrants('parent')).toEqual([])
    expect(defaultGrants('student')).toEqual([])
    expect(defaultGrants('teacher').every((grant) => grant.scope === 'assigned')).toBe(true)
    expect(defaultGrants('finance').some((grant) => grant.code === 'security.manage')).toBe(false)
  })
})
