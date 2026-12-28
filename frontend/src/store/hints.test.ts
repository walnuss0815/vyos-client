import { beforeEach, expect, it } from 'vitest'
import type { NetworkInterface } from '../lib/vyosApi'
import { lastingProblems, useHintsStore } from './hints'

const down = { text: 'Container web is not running', to: '/', severity: 'red' as const }
const { report, recordErrors, clear } = useHintsStore.getState()
const lasting = () => lastingProblems(useHintsStore.getState(), 'containers').map(({ text }) => text)

beforeEach(clear)

it('needs a problem in two answers in a row', () => {
  report('containers', [down], 0)
  expect(lasting()).toEqual([])
  report('containers', [], 15_000)
  report('containers', [down], 30_000)
  expect(lasting()).toEqual([])
  report('containers', [down], 45_000)
  expect(lasting()).toEqual([down.text])
  report('containers', [], 60_000)
  expect(lasting()).toEqual([])
})

it('does not count answers right after each other', () => {
  report('containers', [down], 1000)
  report('containers', [down], 3000)
  expect(lasting()).toEqual([])
  report('containers', [down], 11_000)
  expect(lasting()).toEqual([down.text])
})

it('counts new errors, and starts again if the counter falls back', () => {
  const record = (rxErrors?: number) => recordErrors([{ name: 'eth0', rxErrors, txErrors: rxErrors && 1 } as NetworkInterface])
  const errors = () => useHintsStore.getState().errors.eth0
  record(undefined)
  expect(errors()).toBeUndefined()
  record(12)
  expect(errors()).toEqual({ first: 13, last: 13 })
  record(14)
  expect(errors()).toEqual({ first: 13, last: 15 })
  record(3)
  expect(errors()).toEqual({ first: 4, last: 4 })
})
