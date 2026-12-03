import { QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { useLiveChartsStore } from '../store/liveCharts'
import { server } from '../test/mocks/server'
import { createTestQueryClient } from '../test/testUtils'
import { useThroughputRecorder } from './useThroughputRecorder'

function setup() {
  let calls = 0
  server.use(
    http.get('/api/interfaces', () => {
      calls++
      const bytes = calls * 2048
      return HttpResponse.json({
        interfaces: [{ name: 'eth0', mtu: 1500, operState: 'up', adminState: 'up', addresses: [], rxBytes: bytes, txBytes: bytes }],
      })
    }),
  )
  const queryClient = createTestQueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  renderHook(() => useThroughputRecorder(), { wrapper })
  return { queryClient, calls: () => calls }
}

beforeEach(() => {
  useLiveChartsStore.setState({ enabled: true, throughput: {}, baselines: {} })
})

describe('useThroughputRecorder', () => {
  it('records a sample once a second poll arrives', async () => {
    const { queryClient } = setup()
    await waitFor(() => expect(useLiveChartsStore.getState().baselines.eth0).toBeDefined())

    await queryClient.refetchQueries({ queryKey: ['interfaces'] })

    await waitFor(() => expect(useLiveChartsStore.getState().throughput.eth0).toHaveLength(1))
  })

  it('records nothing while live charts are off', async () => {
    useLiveChartsStore.getState().setEnabled(false)
    const { queryClient, calls } = setup()
    await waitFor(() => expect(calls()).toBe(1))

    await queryClient.refetchQueries({ queryKey: ['interfaces'] })
    await queryClient.refetchQueries({ queryKey: ['interfaces'] })

    expect(calls()).toBe(3)
    expect(useLiveChartsStore.getState().throughput).toEqual({})
    expect(useLiveChartsStore.getState().baselines).toEqual({})
  })
})
