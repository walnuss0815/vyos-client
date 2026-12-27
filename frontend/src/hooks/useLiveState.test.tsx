import { act, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ApiError } from '../lib/api'
import { invalidateConfigQueries } from '../lib/invalidateConfigQueries'
import { useRefreshSettingsStore } from '../store/refreshSettings'
import { createTestQueryClient, renderWithProviders } from '../test/testUtils'
import { isNotConfigured, useLiveState } from './useLiveState'

const notConfigured = new ApiError(404, 'not configured')

function State({ load, enabled, manual }: { load: () => Promise<string>; enabled?: boolean; manual?: boolean }) {
  const { data, error } = useLiveState({
    queryKey: ['state'],
    queryFn: load,
    enabled,
    ...(manual && { refetchInterval: false }),
  })
  return <p>{isNotConfigured(error) ? 'not configured' : (data ?? 'none')}</p>
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  useRefreshSettingsStore.setState({ enabled: true, intervalSeconds: 15 })
})
afterEach(() => {
  vi.useRealTimers()
  useRefreshSettingsStore.setState({ enabled: true, intervalSeconds: 30 })
})

const wait = (seconds: number) => act(() => vi.advanceTimersByTimeAsync(seconds * 1000))

it('refreshes with the chosen interval', async () => {
  const load = vi.fn().mockResolvedValueOnce('old').mockResolvedValue('new')
  renderWithProviders(<State load={load} />)
  expect(await screen.findByText('old')).toBeInTheDocument()
  await wait(16)
  expect(screen.getByText('new')).toBeInTheDocument()

  act(() => useRefreshSettingsStore.setState({ enabled: false }))
  const calls = load.mock.calls.length
  await wait(60)
  expect(load).toHaveBeenCalledTimes(calls)
})

it('refreshes after a commit, also without an interval', async () => {
  const load = vi.fn().mockResolvedValueOnce('old').mockResolvedValue('new')
  const { queryClient } = renderWithProviders(<State load={load} manual />)
  await screen.findByText('old')
  await wait(60)
  expect(load).toHaveBeenCalledTimes(1)
  act(() => invalidateConfigQueries(queryClient))
  expect(await screen.findByText('new')).toBeInTheDocument()
  expect(load).toHaveBeenCalledTimes(2)
})

it('sends no request after a commit if the page is closed or there is no state', async () => {
  const load = vi.fn().mockResolvedValue('state')
  const queryClient = createTestQueryClient()
  queryClient.setDefaultOptions({ queries: { retry: false, gcTime: Infinity } })
  const { rerender, unmount } = renderWithProviders(<State load={load} />, { queryClient })
  await screen.findByText('state')
  rerender(<State load={load} enabled={false} />)
  act(() => invalidateConfigQueries(queryClient))
  await wait(16)
  unmount()
  act(() => invalidateConfigQueries(queryClient))
  await wait(16)
  expect(load).toHaveBeenCalledTimes(1)
})

it('asks for a service that is not configured only once per commit', async () => {
  const load = vi.fn().mockRejectedValueOnce(notConfigured).mockResolvedValue('running')
  const { queryClient } = renderWithProviders(<State load={load} />)
  expect(await screen.findByText('not configured')).toBeInTheDocument()
  await wait(60)
  expect(load).toHaveBeenCalledTimes(1)
  act(() => invalidateConfigQueries(queryClient))
  await waitFor(() => expect(screen.getByText('running')).toBeInTheDocument())
  await wait(16)
  expect(load).toHaveBeenCalledTimes(3)
})

it('keeps trying after any other failure', async () => {
  const load = vi.fn().mockRejectedValueOnce(new ApiError(404, 'request failed with status 404')).mockResolvedValue('up')
  renderWithProviders(<State load={load} />)
  await wait(16)
  expect(screen.getByText('up')).toBeInTheDocument()
})
