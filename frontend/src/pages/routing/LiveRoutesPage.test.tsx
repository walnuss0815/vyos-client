import { screen, within } from '@testing-library/react'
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
    server.use(
      http.get('/api/routes', () =>
        HttpResponse.json({ ipv4: [defaultRoute('0.0.0.0/0')], ipv6: [defaultRoute('::/0')] }),
      ),
    )
    renderWithProviders(<LiveRoutesPage />)

    const ipv4 = await screen.findByRole('region', { name: 'IPv4 routes' })
    expect(within(ipv4).getByText('0.0.0.0/0')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'IPv6 routes' })).getByText('::/0')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /auto-refresh/i })).toBeInTheDocument()
  })

  it('shows an error message when the routes query fails', async () => {
    server.use(http.get('/api/routes', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<LiveRoutesPage />)

    expect(await screen.findByText(/failed to load the live routes/i)).toBeInTheDocument()
  })
})
