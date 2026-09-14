// Rebuild committed platform icons on macOS using native ImageIO/iconutil; no dependencies.
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
if (process.platform !== 'darwin')
  throw Error('Generate icons on macOS; other platforms use committed assets.')
const run = (command, args) => {
  const result = spawnSync(command, args, { stdio: 'inherit' })
  if (result.status !== 0) throw Error(`ICON_GENERATION_FAILED:${command}`)
}
mkdirSync('build', { recursive: true })
run('sips', [
  '-s',
  'format',
  'png',
  'src/renderer/assets/schoolnest.svg',
  '--out',
  'build/icon.png',
])
const temporary = mkdtempSync(join(tmpdir(), 'schoolnest-icons-'))
try {
  const iconset = join(temporary, 'icon.iconset')
  mkdirSync(iconset)
  for (const size of [16, 32, 128, 256, 512]) {
    for (const scale of [1, 2]) {
      run('sips', [
        '-z',
        String(size * scale),
        String(size * scale),
        'build/icon.png',
        '--out',
        join(iconset, `icon_${size}x${size}${scale === 2 ? '@2x' : ''}.png`),
      ])
    }
  }
  run('iconutil', ['-c', 'icns', iconset, '-o', 'build/icon.icns'])
  const sizes = [16, 32, 48, 64, 128, 256],
    frames = []
  for (const size of sizes) {
    const file = join(temporary, `${size}.png`)
    run('sips', ['-z', String(size), String(size), 'build/icon.png', '--out', file])
    frames.push(readFileSync(file))
  }
  // ICO directory with PNG frames, including the required Windows256px image.
  const header = Buffer.alloc(6 + 16 * sizes.length)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(sizes.length, 4)
  let offset = header.length
  frames.forEach((frame, index) => {
    const start = 6 + index * 16
    header[start] = header[start + 1] = sizes[index] % 256
    header.writeUInt16LE(1, start + 4)
    header.writeUInt16LE(32, start + 6)
    header.writeUInt32LE(frame.length, start + 8)
    header.writeUInt32LE(offset, start + 12)
    offset += frame.length
  })
  writeFileSync('build/icon.ico', Buffer.concat([header, ...frames]))
} finally {
  rmSync(temporary, { recursive: true, force: true })
}
