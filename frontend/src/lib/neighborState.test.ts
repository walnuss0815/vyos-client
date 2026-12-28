import { expect, it } from 'vitest'
import { neighborState } from './neighborState'

it.each([
  ['REACHABLE', 'reachable'],
  ['STALE', 'idle'],
  ['DELAY', 'checking'],
  ['PROBE', 'checking'],
  ['FAILED', 'noAnswer'],
  ['INCOMPLETE', 'noAnswer'],
  ['PERMANENT', 'fixed'],
  ['STALE, REACHABLE', 'reachable'],
  ['NEW, STALE', 'idle'],
  ['NEW', 'unknown'],
  ['', 'unknown'],
])('reads "%s" as %s', (text, state) => {
  expect(neighborState(text)).toBe(state)
})
