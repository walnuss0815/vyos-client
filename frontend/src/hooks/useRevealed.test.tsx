import { act, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/testUtils'
import { REVEALED_MS, useRevealed } from './useRevealed'

const PATH = ['system', 'login', 'user', 'bob']

function Page() {
  const { revealed, setRevealed } = useRevealed(PATH)
  return <button onClick={() => setRevealed('hunter2')}>{revealed ?? 'hidden'}</button>
}

afterEach(() => {
  vi.useRealTimers()
})

it('hides a revealed secret after a while', () => {
  vi.useFakeTimers()
  renderWithProviders(<Page />)
  act(() => screen.getByRole('button').click())
  act(() => vi.advanceTimersByTime(REVEALED_MS - 1))
  expect(screen.getByRole('button')).toHaveTextContent('hunter2')
  act(() => vi.advanceTimersByTime(1))
  expect(screen.getByRole('button')).toHaveTextContent('hidden')
})
