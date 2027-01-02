import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import Dhcpv6LeasesPage from './Dhcpv6LeasesPage'

const lease = (address: string, overrides = {}) => ({
  address,
  delegated: address.includes('/'),
  pool: 'LAN',
  hostname: '',
  device: '52:54:00:00:02:01',
  duid: '00:03:00:01:52:54:00:00:02:01',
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
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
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
    '2001:db8::20rejected52:54:00:00:02:011:59:10Make static',
    '2001:db8::100laptop52:54:00:00:02:011:59:10Make static',
    '2001:db8:9::/56Delegated prefix00:03:00:01:aa1:59:10Make static',
  ])
  expect(screen.getByRole('region', { name: 'GUESTS (1)' })).toBeInTheDocument()
  // Their subnets are not in the configuration.
  expect(screen.getByRole('button', { name: 'Make static 2001:db8::100' })).toHaveAttribute('aria-disabled', 'true')

  await fill(screen.getByRole('searchbox', { name: 'Filter' }), '00:03')
  expect(screen.getAllByRole('row')).toHaveLength(2)
})

it('shows the vendor below a MAC address, and finds it with the filter', async () => {
  loadLeases(
    lease('2001:db8::100', { device: 'b8:27:eb:00:00:01', vendor: 'Raspberry Pi Foundation' }),
    lease('2001:db8::101', { device: '00:03:00:01:aa' }),
  )
  renderWithProviders(<Dhcpv6LeasesPage />)
  const lan = within(await screen.findByRole('region', { name: 'LAN (2)' }))
  expect(lan.getAllByRole('row').slice(1).map((row) => within(row).getAllByRole('cell')[2].textContent)).toEqual([
    'b8:27:eb:00:00:01Raspberry Pi Foundation',
    '00:03:00:01:aa',
  ])
  await fill(screen.getByRole('searchbox', { name: 'Filter' }), 'raspberry')
  expect(screen.getAllByRole('row')).toHaveLength(2)
})

// VyOS accepts only one reservation for each device in a subnet.
it('makes an address and a prefix of the same device static in one reservation', async () => {
  const subnet = { 'subnet-id': '1', 'prefix-delegation': { prefix: { '2001:db8:9::': { 'prefix-length': '48' } } } }
  loadConfig({ 'shared-network-name': { LAN: { subnet: { '2001:db8::/64': subnet } } } })
  loadLeases(lease('2001:db8::100', { hostname: 'laptop' }), lease('2001:db8:9::/56'))
  renderWithProviders(<Dhcpv6LeasesPage />)
  const path = ['service', 'dhcpv6-server', 'shared-network-name', 'LAN', 'subnet', '2001:db8::/64', 'static-mapping', 'laptop']
  const click = async (name: string) => userEvent.click(await screen.findByRole('button', { name }))
  await click('Make static 2001:db8::100')
  expect(screen.getByRole('textbox', { name: 'Host name' })).toHaveValue('laptop')
  await click('Queue changes')
  const first = [
    { op: 'set', path: [...path, 'duid'], value: '00:03:00:01:52:54:00:00:02:01' },
    { op: 'set', path: [...path, 'ipv6-address'], value: '2001:db8::100', additive: true },
  ]
  expect(usePendingChangesStore.getState().changes.map((change) => change.op)).toEqual(first)
  expect(screen.getByRole('row', { name: /2001:db8::100 Static New/ })).toBeInTheDocument()

  await click('Make static 2001:db8:9::/56')
  expect(screen.getByRole('textbox', { name: 'Host name' })).toHaveAttribute('readonly')
  await click('Queue changes')
  expect(usePendingChangesStore.getState().changes.map((change) => change.op)).toEqual([
    ...first,
    { op: 'set', path: [...path, 'ipv6-prefix'], value: '2001:db8:9::/56', additive: true },
  ])
  expect(screen.getAllByRole('button', { name: 'Edit reservation laptop' })).toHaveLength(2)
})

it.each([[undefined], [{ disable: {}, 'shared-network-name': { LAN: {} } }]])(
  'does not ask for leases if the server is not running: %o',
  async (config) => {
    loadConfig(config)
    failLeases(502, 'not running')
    renderWithProviders(<Dhcpv6LeasesPage />)
    expect(await screen.findByText('The DHCPv6 server is not running.')).toBeInTheDocument()
    expect(screen.getByText('Not running')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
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
