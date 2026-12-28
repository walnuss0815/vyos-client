import { screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, it } from 'vitest'
import type { DhcpClientLease, NetworkInterface } from '../../lib/vyosApi'
import { server } from '../../test/mocks/server'
import { renderWithProviders } from '../../test/testUtils'
import InterfaceDetails from './InterfaceDetails'

const eth0: NetworkInterface = {
  name: 'eth0',
  mtu: 1500,
  operState: 'up',
  adminState: 'up',
  addresses: [{ family: 'inet', address: '198.51.100.20', prefixLen: 24, scope: 'global', validSeconds: 82800 }],
}
const lease: DhcpClientLease = {
  interface: 'eth0',
  address: '198.51.100.20',
  active: true,
  routers: ['198.51.100.1'],
  nameServers: ['198.51.100.53', '198.51.100.54'],
  server: '198.51.100.2',
  expiry: 'Tue Dec 29 00:29:00 CET 2026',
}

let leaseRequests = 0
const load = (...leases: DhcpClientLease[]) =>
  server.use(
    http.get('/api/dhcp/client-leases', () => {
      leaseRequests++
      return HttpResponse.json({ leases })
    }),
  )
const panel = () => screen.getByRole('region', { name: 'Live state' })

beforeEach(() => {
  leaseRequests = 0
  load()
})

it('shows how often the link changed, and asks for no lease without DHCP', async () => {
  server.use(
    http.get('/api/interfaces/eth0/link-changes', () =>
      HttpResponse.json({ ups: 6, downs: 12, lastChange: '2026-12-27 23:28:26' }),
    ),
  )
  renderWithProviders(<InterfaceDetails iface={eth0} dhcp={false} />)
  expect(await screen.findByText(/6 × up, 12 × down/)).toHaveTextContent('Last: 2026-12-27 23:28:26, router time')
  expect(panel()).not.toHaveTextContent('provider')
  expect(leaseRequests).toBe(0)
})

it('has no information if VyOS answers something else', async () => {
  server.use(
    http.get('/api/interfaces/eth0/link-changes', () => HttpResponse.json({ error: 'x' }, { status: 502 })),
  )
  renderWithProviders(<InterfaceDetails iface={eth0} dhcp={false} />)
  expect(await screen.findByText('No information')).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('shows what came from the provider', async () => {
  load({ ...lease, interface: 'eth1', address: '192.0.2.9' }, lease)
  renderWithProviders(<InterfaceDetails iface={eth0} dhcp />)
  await screen.findByText('198.51.100.20')
  expect(panel()).toHaveTextContent(
    'Address198.51.100.20Router198.51.100.1DNS servers198.51.100.53, 198.51.100.54DHCP server198.51.100.2' +
      'Lease untilTue Dec 29 00:29:00 CET 2026Valid for another 23 h',
  )
  expect(panel()).not.toHaveTextContent('192.0.2.9')
})

it.each<[string, DhcpClientLease[], Partial<NetworkInterface>, string]>([
  ['no answer', [], {}, 'No DHCP server has answered yet.'],
  ['no link', [], { operState: 'down' }, 'No address, because the link is down.'],
  ['an old lease', [{ ...lease, active: false }], {}, 'No valid address at the moment. The last one was 198.51.100.20.'],
])('says why there is no address: %s', async (_, leases, state, text) => {
  load(...leases)
  renderWithProviders(<InterfaceDetails iface={{ ...eth0, ...state }} dhcp />)
  expect(await screen.findByText(text)).toBeInTheDocument()
})

it('claims nothing if the lease can not be loaded', async () => {
  server.use(http.get('/api/dhcp/client-leases', () => HttpResponse.json({ error: 'x' }, { status: 502 })))
  renderWithProviders(<InterfaceDetails iface={eth0} dhcp />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load the address from the provider.')
  expect(panel()).not.toHaveTextContent('No DHCP server')
})
