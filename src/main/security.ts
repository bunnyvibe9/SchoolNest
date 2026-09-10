import { net, protocol, type BrowserWindow } from 'electron'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

export const windowSecurity = {
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
  webSecurity: true,
} as const
const csp =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'; frame-ancestors 'none'"

export function rendererFile(root: string, url: string): string | null {
  try {
    const parsed = new URL(url)
    if (
      parsed.protocol !== 'app:' ||
      parsed.hostname !== 'school' ||
      parsed.port ||
      parsed.username ||
      parsed.password
    )
      return null
    const pathname = decodeURIComponent(parsed.pathname)
    if (pathname.includes('\0') || pathname.includes('\\')) return null
    const candidate = resolve(root, `.${pathname === '/' ? '/index.html' : pathname}`)
    const rel = relative(root, candidate)
    return rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel) ? null : candidate
  } catch {
    return null
  }
}
export function registerAppProtocol(root: string) {
  protocol.handle('app', async (request) => {
    const file = rendererFile(root, request.url)
    if (!file || request.method !== 'GET') return new Response('Forbidden', { status: 403 })
    try {
      const response = await net.fetch(pathToFileURL(file).toString())
      const headers = new Headers(response.headers)
      headers.set('Content-Security-Policy', csp)
      headers.set('X-Content-Type-Options', 'nosniff')
      return new Response(response.body, { status: response.status, headers })
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })
}
export function secureWindow(window: BrowserWindow) {
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => event.preventDefault())
  window.webContents.on('will-attach-webview', (event) => event.preventDefault())
  window.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) =>
    callback(false),
  )
  window.webContents.session.setPermissionCheckHandler(() => false)
}
