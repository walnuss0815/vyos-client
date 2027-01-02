import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { useRefreshSettingsStore } from '../../store/refreshSettings'
import { server } from '../../test/mocks/server'
import { renderWithProviders } from '../../test/testUtils'
import LiveRoutesPage from './LiveRoutesPage'

const defaultRoute = (prefix: string) => ({
  prefix,
  protocol: 'static',
  selected: true,
  distance: 1,
  metric: 0,
  nexthops: [],
})

beforeEach(() => {
  localStorage.clear()
  useRefreshSettingsStore.setState({ enabled: true, intervalSeconds: 30 })
})

describe('LiveRoutesPage', () => {
  it('shows a table for each family and the refresh control', async () => {
    let maxAge: string | null = null
    server.use(
      http.get('/api/routes', ({ request }) => {
        maxAge = new URL(request.url).searchParams.get('maxAge')
        return HttpResponse.json({ ipv4: [defaultRoute('0.0.0.0/0')], ipv6: [defaultRoute('::/0')] })
      }),
    )
    renderWithProviders(<LiveRoutesPage />)

    const ipv4 = await screen.findByRole('region', { name: 'IPv4 routes' })
    expect(within(ipv4).getByText('0.0.0.0/0')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'IPv6 routes' })).getByText('::/0')).toBeInTheDocument()
    // So that open tabs share one reading of a big table.
    expect(maxAge).toBe('2000')
    expect(screen.getByRole('checkbox', { name: /auto-refresh/i })).toBeInTheDocument()
  })

  it('shows the routes of a VRF, but offers none without VRFs', async () => {
    server.use(
      http.get('/api/config/tree', () => HttpResponse.json({ data: { name: { red: { table: '100' } } } })),
      http.get('/api/routes', ({ request }) => {
        const vrf = new URL(request.url).searchParams.get('vrf')
        return HttpResponse.json({ ipv4: [defaultRoute(vrf === 'red' ? '10.0.0.0/8' : '0.0.0.0/0')], ipv6: [] })
      }),
    )
    const { unmount } = renderWithProviders(<LiveRoutesPage />)
    await screen.findByText('0.0.0.0/0')
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'VRF' }), 'red')
    expect(await screen.findByText('10.0.0.0/8')).toBeInTheDocument()
    expect(screen.queryByText('0.0.0.0/0')).not.toBeInTheDocument()
    unmount()

    server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: null })))
    renderWithProviders(<LiveRoutesPage />)
    await screen.findByText('0.0.0.0/0')
    expect(screen.queryByRole('combobox', { name: 'VRF' })).not.toBeInTheDocument()
  })

  it('shows an error message when the routes query fails', async () => {
    server.use(http.get('/api/routes', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<LiveRoutesPage />)

    expect(await screen.findByText(/failed to load the live routes/i)).toBeInTheDocument()
  })
})
