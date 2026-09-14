import { join, resolve } from 'node:path'

export function profilePath(packaged: boolean, appData: string, testPath?: string) {
  // Branding must never select a new database or allow two instances on the old profile.
  return packaged ? join(appData, 'School Manager') : resolve(testPath || '.local/development')
}
