import { act, screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { invalidateConfigQueries } from '../lib/invalidateConfigQueries'
import { useRefreshSettingsStore } from '../store/refreshSettings'
import { server } from '../test/mocks/server'
import { createTestQueryClient, renderWithProviders } from '../test/testUtils'
import { useDHCPLeases, useDhcpv6Leases } from './useDHCPLeases'

const LEASES = { '/api/dhcp/leases': useDHCPLeases, '/api/dhcpv6/leases': useDhcpv6Leases }

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  useRefreshSettingsStore.setState({ enabled: true, intervalSeconds: 15 })
})
afterEach(() => {
  vi.useRealTimers()
  useRefreshSettingsStore.setState({ enabled: true, intervalSeconds: 30 })
})

const wait = (seconds: number) => act(() => vi.advanceTimersByTimeAsync(seconds * 1000))

// Each request takes VyOS several seconds.
it.each(Object.entries(LEASES))('asks %s once a minute at most, except after a commit', async (url, useLeases) => {
  let requests = 0
  server.use(
    http.get(url, () => {
      requests++
      return HttpResponse.json({ leases: [] })
    }),
  )
  function Leases() {
    return <p>{useLeases(true).data ? 'loaded' : 'loading'}</p>
  }
  const queryClient = createTestQueryClient()
  queryClient.setDefaultOptions({ queries: { retry: false, gcTime: Infinity } })

  const { unmount } = renderWithProviders(<Leases />, { queryClient })
  await screen.findByText('loaded')
  await wait(50)
  expect(requests).toBe(1)
  await wait(15)
  expect(requests).toBe(2)

  unmount()
  await wait(5)
  renderWithProviders(<Leases />, { queryClient })
  await wait(5)
  expect(requests).toBe(2)
  act(() => invalidateConfigQueries(queryClient))
  await wait(1)
  expect(requests).toBe(3)
})
