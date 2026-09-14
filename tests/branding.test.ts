import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { profilePath } from '../src/main/profile-path'

it('keeps the legacy packaged profile and installation identity despite the new brand', () => {
  const appData = resolve('test-app-data')
  expect(profilePath(true, appData, resolve('untrusted-test-override'))).toBe(
    join(appData, 'School Manager'),
  )
  expect(profilePath(false, appData)).toBe(resolve('.local/development'))
  expect(profilePath(false, appData, 'isolated-test')).toBe(resolve('isolated-test'))
  const config = readFileSync('electron-builder.yml', 'utf8')
  expect(config).toContain('appId: th.schoolmanager.desktop')
  expect(config).toContain('productName: SchoolNest')
  expect(config).toContain('icon: build/icon.icns')
  expect(config).toContain('icon: build/icon.ico')
})
it('ships valid1024px PNG, complete ICNS and multi-resolution Windows ICO assets', () => {
  const png = readFileSync('build/icon.png')
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1024, 1024])
  const icns = readFileSync('build/icon.icns')
  expect(icns.toString('ascii', 0, 4)).toBe('icns')
  expect(icns.readUInt32BE(4)).toBe(icns.length)
  let offset = 8
  const types = []
  while (offset < icns.length) {
    types.push(icns.toString('ascii', offset, offset + 4))
    const length = icns.readUInt32BE(offset + 4)
    expect(length).toBeGreaterThan(8)
    offset += length
  }
  expect(offset).toBe(icns.length)
  expect(types).toContain('ic10')
  const ico = readFileSync('build/icon.ico'),
    sizes = [16, 32, 48, 64, 128, 256]
  expect(ico.readUInt16LE(0)).toBe(0)
  expect(ico.readUInt16LE(2)).toBe(1)
  expect(ico.readUInt16LE(4)).toBe(sizes.length)
  offset = 6 + 16 * sizes.length
  sizes.forEach((size, index) => {
    const entry = 6 + index * 16,
      length = ico.readUInt32LE(entry + 8)
    expect(ico[entry] || 256).toBe(size)
    expect(ico[entry + 1] || 256).toBe(size)
    expect(ico.readUInt32LE(entry + 12)).toBe(offset)
    const frame = ico.subarray(offset, offset + length)
    expect(frame.subarray(0, 8)).toEqual(png.subarray(0, 8))
    expect([frame.readUInt32BE(16), frame.readUInt32BE(20)]).toEqual([size, size])
    offset += length
  })
  expect(offset).toBe(ico.length)
})
