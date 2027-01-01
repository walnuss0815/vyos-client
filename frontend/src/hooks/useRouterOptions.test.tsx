import { useQuery } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { delay, http, HttpResponse } from 'msw'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import LoadState from '../components/LoadState'
import { invalidateConfigQueries } from '../lib/invalidateConfigQueries'
import { server } from '../test/mocks/server'
import { createTestQueryClient, renderWithProviders } from '../test/testUtils'
import { useRouterOptions } from './useRouterOptions'
import { useSystemInfo } from './useSystemInfo'

// What the router has, and what was asked, in this order.
let version: string
let trees: Record<string, object | null>
let generate: object | undefined
let asked: string[]

beforeEach(() => {
  version = '2025.11'
  trees = { '2025.11': { old: {} }, '2026.11': { new: {} } }
  generate = {}
  asked = []
  // Like the backend, which only notices another version in the system info.
  let known = version
  server.use(
    http.get('/api/system/info', () => {
      asked.push('info')
      known = version
      return HttpResponse.json({ hostname: 'r1', version })
    }),
    http.get('/api/config/options', () => {
      asked.push('options')
      return HttpResponse.json({ version: known, options: trees[known], generate })
    }),
  )
})

afterEach(() => void vi.useRealTimers())

function Options() {
  const { has, loaded } = useRouterOptions()
  return (
    <p>
      {loaded ? 'loaded' : 'loading'}
      {has(['old']) && ' old'}
      {has(['new']) && ' new'}
    </p>
  )
}

/** Like the layout, which shows the name of the router. */
function Page() {
  useSystemInfo()
  return <Options />
}

describe('useRouterOptions', () => {
  it('asks for the options after the version, once for everybody', async () => {
    renderWithProviders(
      <>
        <Page />
        <Options />
        <Options />
      </>,
    )
    expect(screen.getAllByText('loading old new')).toHaveLength(3)
    await waitFor(() => expect(screen.getAllByText('loaded old')).toHaveLength(3))
    expect(asked).toEqual(['info', 'options'])
  })

  it('does not use the list from before an update that nobody has noticed yet', async () => {
    // The sign-in page has been open since before the update.
    const queryClient = createTestQueryClient()
    queryClient.setQueryDefaults(['system-info'], { gcTime: Infinity })
    queryClient.setQueryData(['system-info'], { version: '2025.11' }, { updatedAt: Date.now() - 60_000 })
    version = '2026.11'
    renderWithProviders(<Page />, { queryClient })
    expect(await screen.findByText('loaded new')).toBeInTheDocument()
    expect(asked).toEqual(['info', 'options'])
  })

  it('loads again when the version changes, and shows everything until then', async () => {
    const { queryClient } = renderWithProviders(<Page />)
    await screen.findByText('loaded old')

    // A commit, but the same version.
    invalidateConfigQueries(queryClient)
    await waitFor(() => expect(asked).toEqual(['info', 'options', 'info']))
    await delay(50)
    expect(asked).toHaveLength(3)

    version = '2026.11'
    const seen: string[] = []
    const observer = new MutationObserver(() => seen.push(document.body.textContent))
    observer.observe(document.body, { subtree: true, childList: true, characterData: true })
    invalidateConfigQueries(queryClient)
    expect(await screen.findByText('loaded new')).toBeInTheDocument()
    observer.disconnect()
    expect(seen[0]).toBe('loaded old new')
    expect(asked.slice(3)).toEqual(['info', 'options'])
  })

  it.each([
    ['the router has no list', () => HttpResponse.json({ version: '2025.11', options: null })],
    ['the request fails', () => HttpResponse.json({ error: 'broken' }, { status: 500 })],
    ['there is no answer', () => HttpResponse.error()],
  ])('knows every option if %s', async (_, answer) => {
    let count = 0
    server.use(
      http.get('/api/config/options', () => {
        count++
        return answer()
      }),
    )
    renderWithProviders(<Page />)
    expect(await screen.findByText('loaded old new')).toBeInTheDocument()
    await delay(50)
    expect(count).toBe(1)
  })

  it('knows every option if the version is unknown', async () => {
    server.use(http.get('/api/system/info', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<Page />)
    expect(await screen.findByText('loaded old new')).toBeInTheDocument()
    expect(asked).toEqual([])
  })

  it('asks again while something is missing, but not for what is there', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    function Pages() {
      const [count, setCount] = useState(0)
      return (
        <>
          <button onClick={() => setCount(count + 1)}>Next page</button>
          <Page />
          {count > 0 && <Options key={count} />}
        </>
      )
    }
    trees['2025.11'] = null
    generate = undefined
    renderWithProviders(<Pages />)
    await screen.findByText('loaded old new')
    trees['2025.11'] = { old: {} }
    await act(() => vi.advanceTimersByTimeAsync(11_000))
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    await waitFor(() => expect(screen.getAllByText('loaded old')).toHaveLength(2))

    // Without what the router can generate, which the backend reads later.
    const incomplete = asked.length
    generate = {}
    await act(() => vi.advanceTimersByTimeAsync(11_000))
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    await waitFor(() => expect(asked.length).toBeGreaterThan(incomplete))

    await act(() => vi.advanceTimersByTimeAsync(1000))
    const before = asked.length
    await act(() => vi.advanceTimersByTimeAsync(3_600_000))
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(asked).toHaveLength(before)
  })
})

describe('LoadState', () => {
  function ConfigPage() {
    const { data } = useQuery({ queryKey: ['config-tree', 'x'], queryFn: () => Promise.resolve('x') })
    return (
      <LoadState loaded={data !== undefined} isError={false} error="">
        <input aria-label="Name" />
      </LoadState>
    )
  }

  it('waits for the options', async () => {
    let answer: () => void = () => {}
    const waiting = new Promise<void>((resolve) => (answer = resolve))
    server.use(
      http.get('/api/config/options', async () => {
        await waiting
        return HttpResponse.json({ version, options: { old: {} } })
      }),
    )
    renderWithProviders(<ConfigPage />)
    await waitFor(() => expect(asked).toEqual(['info']))
    await delay(50)
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument()
    answer()
    expect(await screen.findByLabelText('Name')).toBeInTheDocument()
  })

  it.each(['/api/config/options', '/api/system/info'])('waits 3 seconds at most if %s hangs', async (path) => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    server.use(http.get(path, () => delay('infinite')))
    renderWithProviders(<ConfigPage />)
    await act(() => vi.advanceTimersByTimeAsync(2500))
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(600))
    expect(screen.getByLabelText('Name')).toBeInTheDocument()
  })

  it('keeps what is typed when the options are loaded again', async () => {
    const { queryClient } = renderWithProviders(
      <>
        <Page />
        <ConfigPage />
      </>,
    )
    const field = await screen.findByLabelText('Name')
    version = '2026.11'
    invalidateConfigQueries(queryClient)
    await screen.findByText('loaded new')
    expect(screen.getByLabelText('Name')).toBe(field)
  })
})
