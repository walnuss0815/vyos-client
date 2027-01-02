import { act, screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { server } from '../test/mocks/server'
import { renderWithProviders } from '../test/testUtils'
import { useUsesWarning } from './useUsesWarning'

function Probe() {
  const { warning, loading } = useUsesWarning()
  return (
    <>
      <span>{loading ? 'loading' : 'loaded'}</span>
      <span>{warning(() => ['Protocols: Static route 10.0.0.0/8']) ?? 'no question'}</span>
      <span>{warning(() => []) ?? 'no question'}</span>
    </>
  )
}

describe('useUsesWarning', () => {
  it('names what uses it, and has no question for what is unused', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: {} })))
    renderWithProviders(<Probe />)
    expect(await screen.findByText(/Still used by Protocols: Static route 10\.0\.0\.0\/8/)).toBeInTheDocument()
    expect(screen.getByText('no question')).toBeInTheDocument()
    expect(screen.getByText('loaded')).toBeInTheDocument()
  })

  it('asks in general if the configuration cannot be loaded, and a new try is no loading', async () => {
    let release: () => void = () => {}
    let tries = 0
    server.use(
      http.get('/api/config/tree', async () => {
        if (++tries > 1) await new Promise<void>((resolve) => (release = resolve))
        return HttpResponse.json({ error: 'x' }, { status: 502 })
      }),
    )
    const { queryClient } = renderWithProviders(<Probe />)
    expect(screen.getByText('loading')).toBeInTheDocument()
    expect(await screen.findAllByText(/It is not known what still uses this/)).toHaveLength(2)
    expect(await screen.findByText('loaded')).toBeInTheDocument()

    const retry = queryClient.refetchQueries({ queryKey: ['config-tree'], exact: true })
    await waitFor(() => expect(tries).toBe(2))
    expect(screen.getByText('loaded')).toBeInTheDocument()
    release()
    await act(() => retry)
    expect(screen.getByText('loaded')).toBeInTheDocument()
  })
})
