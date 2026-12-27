import { QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { useLayoutEffect, type ReactNode } from 'react'
import { expect, it } from 'vitest'
import { server } from '../test/mocks/server'
import { createTestQueryClient } from '../test/testUtils'
import { useLogs } from './useLogs'

/** Renders the hook against logs that contain the given lines. */
function renderLogs(logs: Record<string, string[]>) {
  server.use(
    http.get('/api/logs', ({ request }) =>
      HttpResponse.json({ lines: logs[new URL(request.url).searchParams.get('source')!], truncated: false }),
    ),
  )
  const queryClient = createTestQueryClient()
  queryClient.setDefaultOptions({ queries: { retry: false, gcTime: Infinity } })
  const seen: string[] = []
  const view = renderHook(
    ({ source }) => {
      const result = useLogs({ source, lines: 100, autoPoll: false })
      useLayoutEffect(() => void seen.push(`${source}: ${result.lines.join()}`))
      return result
    },
    {
      initialProps: { source: 'ssh' },
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      ),
    },
  )
  return { ...view, seen }
}

it('appends only the new lines of each fetch', async () => {
  const logs = { ssh: ['a', 'b'] }
  const { result } = renderLogs(logs)
  await waitFor(() => expect(result.current.lines).toEqual(['a', 'b']))

  logs.ssh = ['b', 'c']
  await act(() => result.current.refetch())
  await waitFor(() => expect(result.current.lines).toEqual(['a', 'b', 'c']))
  await act(() => result.current.refetch())
  expect(result.current.lines).toEqual(['a', 'b', 'c'])
})

it('never shows the lines of another log, and shows a known one at once', async () => {
  const { result, rerender, seen } = renderLogs({ ssh: ['a'], vpn: ['z'] })
  await waitFor(() => expect(result.current.lines).toEqual(['a']))

  rerender({ source: 'vpn' })
  expect(result.current.lines).toEqual([])
  await waitFor(() => expect(result.current.lines).toEqual(['z']))

  rerender({ source: 'ssh' })
  expect(result.current.lines).toEqual(['a'])
  expect(seen).not.toContain('vpn: a')
  expect(seen).not.toContain('ssh: z')
})

it('shows the lines again after a refresh when they were cleared', async () => {
  const { result } = renderLogs({ ssh: ['a'] })
  await waitFor(() => expect(result.current.lines).toEqual(['a']))

  act(() => result.current.clear())
  expect(result.current.lines).toEqual([])
  await act(() => result.current.refetch())
  await waitFor(() => expect(result.current.lines).toEqual(['a']))
})
