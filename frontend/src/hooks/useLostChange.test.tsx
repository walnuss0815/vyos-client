import { QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { ConfigOp } from '../lib/vyosApi'
import { useLostChangeStore } from '../store/lostChange'
import type { PendingChange } from '../store/pendingChanges'
import { createTestQueryClient } from '../test/testUtils'
import { useLostChange } from './useLostChange'

const rule = (number: string) => ({ nat: { source: { rule: { [number]: { description: 'a' } } } } })
const change = (op: ConfigOp['op'], path: string, value?: string): PendingChange => {
  const change = { op, path: path.split(' '), value }
  return { id: path, op: change, label: path }
}
const NUMBERS = [change('delete', 'nat source rule 5'), change('set', 'nat source rule 10 description', 'a')]
const PASSWORD = [change('set', 'system login user a authentication plaintext-password', 'x')]
const MINUTE = 60_000

/** What the router has, how long it takes to answer, and whether it can. */
let config: unknown
let takes: number
let fails: boolean
let requests: number

beforeEach(() => {
  vi.useFakeTimers()
  useLostChangeStore.setState({ lost: null })
  config = rule('5')
  takes = 0
  fails = false
  requests = 0
  vi.stubGlobal('fetch', (_: string, { signal }: RequestInit) => {
    requests++
    return new Promise((resolve, reject) => {
      signal?.addEventListener('abort', () => reject(signal.reason))
      setTimeout(() => resolve(Response.json(fails ? { error: 'x' } : { data: config }, { status: fails ? 502 : 200 })), takes)
    })
  })
  const queryClient = createTestQueryClient()
  renderHook(() => useLostChange(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const wait = (changes: PendingChange[], ms = 2 * MINUTE) =>
  act(async () => useLostChangeStore.getState().wait({ until: Date.now() + ms, changes }))
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const isWaiting = () => useLostChangeStore.getState().lost !== null

it.each([
  ['the numbers, then the password', NUMBERS, PASSWORD],
  ['the password, then the numbers', PASSWORD, NUMBERS],
])('waits for the new numbers if what is discarded is %s', async (_, first, second) => {
  await wait(first)
  await wait(second)
  await pass(30_000)
  expect(isWaiting()).toBe(true)
  config = rule('10')
  await pass(10_000)
  expect(isWaiting()).toBe(false)
})

it('sees at the first look that all of them are there', async () => {
  await wait(PASSWORD)
  await wait(NUMBERS)
  config = rule('10')
  await pass(10_000)
  expect(isWaiting()).toBe(false)
})

it('takes no secret for a proof, because its value is hidden', async () => {
  await wait(PASSWORD)
  await pass(MINUTE)
  expect(isWaiting()).toBe(true)
  await pass(MINUTE + 10_000)
  expect(isWaiting()).toBe(false)
})

it.each([
  ['before', [], NUMBERS],
  ['after', NUMBERS, []],
])('still waits for an import that was sent %s a change that is there', async (_, first, second) => {
  config = rule('10')
  await wait(first)
  await wait(second)
  await pass(MINUTE)
  expect(isWaiting()).toBe(true)
})

it('waits until the last of the changes must be done', async () => {
  await wait(NUMBERS, 2 * MINUTE)
  await wait(PASSWORD, MINUTE)
  await pass(MINUTE + 30_000)
  expect(isWaiting()).toBe(true)
  await pass(MINUTE)
  expect(isWaiting()).toBe(false)
})

it('ends once VyOS must be done, also if the router does not answer', async () => {
  fails = true
  await wait(NUMBERS)
  await pass(MINUTE)
  expect(isWaiting()).toBe(true)
  await pass(MINUTE + 10_000)
  expect(isWaiting()).toBe(false)
  const before = requests
  await pass(MINUTE)
  expect(requests).toBe(before)
})

it('gives a slow router the time that the backend gives it', async () => {
  takes = 25_000
  config = rule('10')
  await wait(NUMBERS)
  await pass(40_000)
  expect(isWaiting()).toBe(false)
})
