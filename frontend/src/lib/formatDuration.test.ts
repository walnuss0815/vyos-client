import { expect, it } from 'vitest'
import { formatDuration } from './formatDuration'

it.each([
  [0, '0s'],
  [59, '59s'],
  [60, '1m'],
  [3599, '59m 59s'],
  [3605, '1h'],
  [93784, '1d 2h'],
])('formats %d seconds as %s', (seconds, text) => {
  expect(formatDuration(seconds)).toBe(text)
})
