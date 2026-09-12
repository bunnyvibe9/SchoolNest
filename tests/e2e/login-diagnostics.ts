import type { Page, TestInfo } from '@playwright/test'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

// Capture before fixture cleanup. Never collect input values, DB contents or IPC payloads.
export async function captureLoginDiagnostics(page: Page, info: TestInfo, folder: string) {
  async function attach(name: string, body: string | Buffer, contentType: string) {
    // The list reporter does not persist body-only attachments. Write real artifacts for CI.
    const path = info.outputPath(name)
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
    writeFileSync(path, body, { mode: 0o600 })
    await info.attach(name, { path, contentType })
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const state = await Promise.race([
      page.evaluate(() => ({
        origin: location.origin,
        userAgent: navigator.userAgent,
        readyState: document.readyState,
        visibility: document.visibilityState,
        focusedControl: document.activeElement?.id,
        loginPresent: !!document.querySelector('#password'),
        workspacePresent: !!document.querySelector('.app-layout'),
        teacherLinkPresent: !!document.querySelector('a[href="#/teachers"]'),
        inputs: Array.from(document.querySelectorAll<HTMLInputElement>('#username, #password')).map(
          (input) => ({
            id: input.id,
            type: input.type,
            disabled: input.disabled,
            hasValue: input.value !== '',
            valid: input.validity.valid,
          }),
        ),
        buttons: Array.from(document.querySelectorAll('button'))
          .slice(0, 30)
          .map((button) => ({
            text: button.textContent?.trim().slice(0, 100),
            disabled: button.disabled,
            busy: button.getAttribute('aria-busy'),
          })),
        alerts: Array.from(document.querySelectorAll('[role="alert"]'))
          .slice(0, 5)
          .map((node) => node.textContent?.slice(0, 500)),
      })),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Diagnostic timeout')), 1500)
      }),
    ])
    await attach('login-state.json', JSON.stringify(state, null, 2), 'application/json')
  } catch {
    try {
      await attach(
        'login-diagnostics-unavailable.txt',
        'Renderer capture unavailable after failure',
        'text/plain',
      )
    } catch {
      /* Diagnostic failures must not replace the original test failure. */
    }
  } finally {
    clearTimeout(timer)
  }
  for (const name of ['app.log', 'error.log']) {
    try {
      const path = join(folder, 'logs', name)
      if (existsSync(path)) await attach(name, readFileSync(path).subarray(-16384), 'text/plain')
    } catch {
      /* Preserve the original test failure if a diagnostic log is unavailable. */
    }
  }
}
