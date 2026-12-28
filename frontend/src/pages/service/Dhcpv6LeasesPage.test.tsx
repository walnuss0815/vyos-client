import { screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, it } from 'vitest'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import Dhcpv6LeasesPage from './Dhcpv6LeasesPage'

const lease = (address: string, overrides = {}) => ({
  address,
  delegated: address.includes('/'),
  pool: 'LAN',
  hostname: '',
  device: '52:54:00:00:02:01',
  state: 'active',
  remaining: '1:59:10',
  ...overrides,
})
const loadConfig = (dhcpv6?: unknown) =>
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: { 'dhcpv6-server': dhcpv6 } })))
const loadLeases = (...leases: unknown[]) =>
  server.use(http.get('/api/dhcpv6/leases', () => HttpResponse.json({ leases })))
const failLeases = (status: number, error: string) =>
  server.use(http.get('/api/dhcpv6/leases', () => HttpResponse.json({ error }, { status })))

beforeEach(() => {
  loadConfig({ 'shared-network-name': { LAN: {} } })
  loadLeases(lease('2001:db8::100'))
})

it('has a table for each network, with addresses and delegated prefixes', async () => {
  loadLeases(
    lease('2001:db8:9::/56', { device: '00:03:00:01:aa' }),
    lease('2001:db8::100', { hostname: 'laptop' }),
    lease('2001:db8::20', { state: 'rejected' }),
    lease('2001:db8:5::1', { pool: 'GUESTS' }),
  )
  renderWithProviders(<Dhcpv6LeasesPage />)
  const lan = within(await screen.findByRole('region', { name: 'LAN (3)' }))
  expect(lan.getAllByRole('row').slice(1).map((row) => row.textContent)).toEqual([
    '2001:db8::20rejected52:54:00:00:02:011:59:10',
    '2001:db8::100laptop52:54:00:00:02:011:59:10',
    '2001:db8:9::/56Delegated prefix00:03:00:01:aa1:59:10',
  ])
  expect(screen.getByRole('region', { name: 'GUESTS (1)' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /make static/i })).not.toBeInTheDocument()

  await fill(screen.getByRole('searchbox', { name: 'Filter' }), '00:03')
  expect(screen.getAllByRole('row')).toHaveLength(2)
})

it.each([[undefined], [{ disable: {}, 'shared-network-name': { LAN: {} } }]])(
  'does not ask for leases if the server is not running: %o',
  async (config) => {
    loadConfig(config)
    failLeases(502, 'not running')
    renderWithProviders(<Dhcpv6LeasesPage />)
    expect(await screen.findByText('The DHCPv6 server is not running.')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  },
)

it('is not an error if VyOS says that the server is not configured', async () => {
  failLeases(404, 'not configured')
  renderWithProviders(<Dhcpv6LeasesPage />)
  expect(await screen.findByText('The DHCPv6 server is not running.')).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('shows an error message when the leases fail', async () => {
  failLeases(502, 'unreachable')
  renderWithProviders(<Dhcpv6LeasesPage />)
  expect(await screen.findByText('Failed to load the DHCPv6 leases.')).toBeInTheDocument()
  expect(screen.queryByRole('table')).not.toBeInTheDocument()
})

it('shows the leases also if only the configuration fails', async () => {
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
  renderWithProviders(<Dhcpv6LeasesPage />)
  expect(await screen.findByText('2001:db8::100')).toBeInTheDocument()
  expect(screen.getByRole('alert')).toHaveTextContent('Failed to load service configuration.')
})
