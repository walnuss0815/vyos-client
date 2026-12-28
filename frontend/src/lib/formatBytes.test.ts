import { describe, expect, it } from 'vitest'
import { formatBytes, formatHits, formatUsage } from './formatBytes'

it('shows the unit of a usage twice only if it differs', () => {
  expect(formatUsage(2.6 * 1024 ** 3, 7.64 * 1024 ** 3)).toBe('2.60 / 7.64 GB')
  expect(formatUsage(512 * 1024 ** 2, 1.92 * 1024 ** 3)).toBe('512.00 MB / 1.92 GB')
  expect(formatUsage(0, 1024)).toBe('0 B / 1.00 KB')
})

describe('formatBytes', () => {
  it('shows whole bytes with no decimal places', () => {
    expect(formatBytes(512)).toBe('512 B')
  })

  it('scales up to KB/MB/GB/TB with 2 decimal places', () => {
    expect(formatBytes(1536)).toBe('1.50 KB')
    expect(formatBytes(1024 * 1024 * 1.25)).toBe('1.25 MB')
    expect(formatBytes(1024 ** 3 * 15.32)).toBe('15.32 GB')
    expect(formatBytes(1024 ** 4 * 2)).toBe('2.00 TB')
  })

  it('caps at TB rather than continuing to a larger unit', () => {
    expect(formatBytes(1024 ** 5)).toBe('1024.00 TB')
  })

  it('returns "0 B" for zero, negative, or non-finite input', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(-100)).toBe('0 B')
    expect(formatBytes(NaN)).toBe('0 B')
    expect(formatBytes(Infinity)).toBe('0 B')
  })
})

describe('formatHits', () => {
  it('shows packets and bytes, and keeps the unit with its number', () => {
    expect(formatHits({ packets: 1204, bytes: 72240 })).toBe('1,204 (70.55\u00a0KB)')
    expect(formatHits({ packets: 0, bytes: 0 })).toBe('0 (0\u00a0B)')
  })
})
