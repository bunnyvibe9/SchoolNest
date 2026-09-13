import { test, expect, _electron as electron } from '@playwright/test'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setupInput } from '../fixtures'
import { scryptSync } from 'node:crypto'

test('fails closed on a real KDF thread exit and drains pending password IPC before closing SQLite', async () => {
  const root = mkdtempSync(join(tmpdir(), 'school-password-worker-ui-'))
  const app = await electron.launch({
    args: ['.'],
    env: { ...process.env, SCHOOL_TEST_USER_DATA: root },
  })
  try {
    const page = await app.firstWindow()
    await expect(page.getByRole('heading', { name: 'ยินดีต้อนรับ' })).toBeVisible()
    expect(
      await page.evaluate((input) => window.school.setup.complete(input), setupInput),
    ).toMatchObject({ success: true })
    await page.reload()
    await expect(page.getByRole('heading', { name: 'เข้าสู่ระบบ', exact: true })).toBeVisible()
    expect(
      await page.evaluate((input) => window.school.auth.login(input), setupInput.admin),
    ).toMatchObject({ success: true })
    await app.evaluate('globalThis.__name = (target) => target')
    const salt = Buffer.alloc(16, 7)
    const legacy = `scrypt$32768$8$3$${salt.toString('hex')}$${scryptSync('synthetic-legacy', salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }).toString('hex')}`
    expect(
      await app.evaluate(
        async ({ app }, input) => {
          const fs = process.getBuiltinModule('fs'),
            path = process.getBuiltinModule('path')
          const require = process
            .getBuiltinModule('module')
            .createRequire(`${app.getAppPath()}/package.json`)
          // Optional ASAR module smoke, never launch the packaged app or its real profile.
          const directory = input.packaged
            ? path.join(path.dirname(input.packaged), 'chunks')
            : `${app.getAppPath()}/out/main/chunks`
          const module = fs
            .readdirSync(directory)
            .filter((name) => name.endsWith('.cjs'))
            .map((name) => require(path.join(directory, name)))
            .find(
              (value) =>
                typeof value.hashPassword === 'function' &&
                typeof value.verifyPassword === 'function',
            )
          if (!module) throw Error('PASSWORD_TEST_MODULE_MISSING')
          const hash = await module.hashPassword('synthetic-legacy')
          return [
            await module.verifyPassword('synthetic-legacy', input.legacy),
            await module.verifyPassword('synthetic-legacy', hash),
            await module.verifyPassword('wrong', hash),
          ]
        },
        { legacy, packaged: process.env.SCHOOL_TEST_RESTORE_WORKER },
      ),
    ).toEqual([true, true, false])
    await app.evaluate(() => {
      const threads = process.getBuiltinModule('worker_threads'),
        Original = threads.Worker
      threads.Worker = new Proxy(Original, {
        construct(target, args) {
          threads.Worker = Original
          const worker = Reflect.construct(target, args)
          worker.once('online', () => {
            void worker.terminate()
          })
          return worker
        },
      })
    })
    expect(await page.evaluate(() => window.school.auth.logout())).toMatchObject({ success: true })
    expect(
      await page.evaluate((input) => window.school.auth.login(input), setupInput.admin),
    ).toMatchObject({ success: false, error: { code: 'INTERNAL_ERROR' } })
    // Deliberate recovery from an injected worker death, not a retry masking a flaky login.
    const loggedIn = await page.evaluate(
      (input) => window.school.auth.login(input),
      setupInput.admin,
    )
    if (!loggedIn.success) throw Error('Expected login after injected worker death')
    await app.evaluate(({ app }, root) => {
      const fs = process.getBuiltinModule('fs')
      const require = process
        .getBuiltinModule('module')
        .createRequire(`${app.getAppPath()}/package.json`)
      const Database = require('better-sqlite3'),
        close = Database.prototype.close
      Database.prototype.close = function (this: { name: string }, ...args: unknown[]) {
        if (this.name === `${app.getPath('userData')}/school.db`)
          fs.appendFileSync(`${root}/order`, 'primary-close\n')
        return Reflect.apply(close, this, args)
      }
      app.once('will-quit', () => fs.appendFileSync(`${root}/order`, 'will-quit\n'))
      const threads = process.getBuiltinModule('worker_threads'),
        Original = threads.Worker
      threads.Worker = new Proxy(Original, {
        construct(target, args) {
          threads.Worker = Original
          const worker = Reflect.construct(target, args),
            post = worker.postMessage.bind(worker)
          worker.postMessage = (input: unknown) => {
            ;(globalThis as unknown as { releasePassword?: () => void }).releasePassword = () =>
              post(input)
          }
          worker.once('exit', () => fs.appendFileSync(`${root}/order`, 'worker-exit\n'))
          return worker
        },
      })
    }, root)
    // The renderer goes away on quit; outcome is checked via Main lifecycle evidence, not this reply.
    const pending = page
      .evaluate((input) => window.school.users.resetPassword(input), {
        id: loggedIn.data.id,
        password: setupInput.admin.password,
      })
      .catch(() => null)
    await expect
      .poll(() =>
        app.evaluate(
          () => typeof (globalThis as unknown as { releasePassword?: () => void }).releasePassword,
        ),
      )
      .toBe('function')
    const closed = app.waitForEvent('close')
    await app.evaluate(({ app }) => app.quit())
    await expect.poll(() => existsSync(join(root, 'order'))).toBe(true)
    expect(readFileSync(join(root, 'order'), 'utf8')).toBe('will-quit\n')
    await app.evaluate(() => {
      const state = globalThis as unknown as { releasePassword?: () => void }
      state.releasePassword!()
      delete state.releasePassword
    })
    await closed
    await pending
    expect(readFileSync(join(root, 'order'), 'utf8')).toBe(
      'will-quit\nworker-exit\nprimary-close\n',
    )
  } finally {
    await app
      .evaluate(() =>
        (globalThis as unknown as { releasePassword?: () => void }).releasePassword?.(),
      )
      .catch(() => {})
    await app.close().catch(() => {})
    rmSync(root, { recursive: true, force: true })
  }
})
