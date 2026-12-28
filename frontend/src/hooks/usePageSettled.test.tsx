import { useQuery } from '@tanstack/react-query'
import { act, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/testUtils'
import { usePageSettled } from './usePageSettled'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

function Page({ answer }: { answer: Promise<string> }) {
  useQuery({ queryKey: ['page'], queryFn: () => answer })
  return usePageSettled() ? 'settled' : 'waiting'
}

it('waits for the data of the page', async () => {
  let finish: (data: string) => void = () => {}
  renderWithProviders(<Page answer={new Promise((resolve) => (finish = resolve))} />)
  await wait(5000)
  expect(screen.getByText('waiting')).toBeInTheDocument()
  finish('data')
  await wait(600)
  expect(screen.getByText('settled')).toBeInTheDocument()
})

it('does not wait forever', async () => {
  renderWithProviders(<Page answer={new Promise(() => {})} />)
  await wait(16_000)
  expect(screen.getByText('settled')).toBeInTheDocument()
})
