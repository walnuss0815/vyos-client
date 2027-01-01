import { QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { delay, http, HttpResponse } from 'msw'
import { useLayoutEffect, type ReactNode } from 'react'
import { expect, it } from 'vitest'
import { server } from '../test/mocks/server'
import { createTestQueryClient } from '../test/testUtils'
import { useLogs } from './useLogs'

/** Renders the hook against logs that contain the given lines. */
function renderLogs(logs: Record<string, string[]>) {
  server.use(
    http.get('/api/logs', async ({ request }) => {
      await delay(20)
      return HttpResponse.json({ lines: logs[new URL(request.url).searchParams.get('source')!], truncated: false })
    }),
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
  // A fetch of the poll: not the hook's own refetch, which is the "Refresh" button.
  // The hook is told of the result a moment later.
  const poll = async () => {
    await queryClient.refetchQueries({ queryKey: ['logs'] })
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  return { ...view, seen, poll }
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

it('keeps a log cleared over the next polls, and shows only what came after', async () => {
  const logs = { ssh: ['a', 'b'] }
  const { result, poll } = renderLogs(logs)
  await waitFor(() => expect(result.current.lines).toEqual(['a', 'b']))

  act(() => result.current.clear())
  await act(poll)
  expect(result.current.lines).toEqual([])

  // The same line again, but as a new one.
  logs.ssh = ['b', 'a']
  await act(poll)
  expect(result.current.lines).toEqual(['a'])
})

it('keeps a log cleared while a request is running', async () => {
  const { result, poll } = renderLogs({ ssh: ['a'] })
  await waitFor(() => expect(result.current.lines).toEqual(['a']))

  let request: Promise<unknown>
  act(() => void (request = poll()))
  act(() => result.current.clear())
  await act(() => request)
  expect(result.current.lines).toEqual([])
})
