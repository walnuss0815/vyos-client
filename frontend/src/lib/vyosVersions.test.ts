import { expect, it } from 'vitest'
import { isNewer, uptimeSeconds, versionWarning } from './vyosVersions'

const ROLLING = '2026.12.24-0014-rolling'

it.each([
  ['2026.02', '2026.11'],
  ['1.5-stream-2025-Q2', '2025.11'],
  ['1.5-stream-2025-Q1', '1.5-stream-2025-Q2'],
  ['2026.11.28-0014-rolling', ROLLING],
  ['2026.12.24-0013-rolling', ROLLING],
  ['2026.11', '2026.11'],
  // Names of other forms can't be compared.
  ['my-build', '2026.11'],
])('has nothing to say about %s to %s', (from, to) => {
  expect(versionWarning(from, to)).toBeUndefined()
})

it.each([
  ['2026.11', '2026.02'],
  ['2026.11', '1.5-stream-2025-Q2'],
  ['1.5-stream-2025-Q2', '1.5-stream-2025-Q1'],
  [ROLLING, '2026.11.28-0014-rolling'],
])('warns that %s to %s is older', (from, to) => {
  expect(versionWarning(from, to)).toMatch(`${to} is older than ${from}`)
})

it('warns about a change between Stream and rolling, in both directions', () => {
  expect(versionWarning('2026.02', ROLLING)).toMatch(/from Stream to rolling/)
  expect(versionWarning(ROLLING, '2026.11')).toMatch(/from rolling to Stream/)
  expect(versionWarning('1.5-stream-2025-Q2', ROLLING)).toMatch(/from Stream to rolling/)
})

it.each([
  ['2026.02', '2026.11', true],
  ['1.5-stream-2025-Q2', '2025.11', true],
  ['2026.11.28-0014-rolling', ROLLING, true],
  ['2026.11', '2026.02', false],
  ['2026.11', '2026.11', false],
  // Nobody can tell.
  ['2026.02', ROLLING, false],
  ['2026.02', 'my-build', false],
  ['my-build', '2026.11', false],
])('knows whether %s to %s is newer', (from, to, expected) => {
  expect(isNewer(from, to)).toBe(expected)
})

it('reads how long the router is up', () => {
  expect(uptimeSeconds('12s')).toBe(12)
  expect(uptimeSeconds('5m 12s')).toBe(312)
  expect(uptimeSeconds('3w 2d 5h 12m 45s')).toBe((((3 * 7 + 2) * 24 + 5) * 60 + 12) * 60 + 45)
  expect(uptimeSeconds('')).toBeUndefined()
  expect(uptimeSeconds('unknown')).toBeUndefined()
})
