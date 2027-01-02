import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { loadClient } from '../../test/client'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import DhcpServerPages from './DhcpServerPages'
import Dhcpv6LeasesPage from './Dhcpv6LeasesPage'
import Dhcpv6NetworkPage from './Dhcpv6NetworkPage'
import Dhcpv6ServerPage from './Dhcpv6ServerPage'
import ServiceLayout from './ServiceLayout'

const network = (name: string, prefix: string) => ({
  'shared-network-name': {
    [name]: { subnet: { [`${prefix}::/64`]: { 'subnet-id': '1', range: { 1: { start: `${prefix}::100`, stop: `${prefix}::109` } } } } },
  },
})
const CONFIG: Record<string, unknown> = {
  service: { 'dhcpv6-server': network('LAN', '2001:db8:1') },
  vrf: { name: { red: { table: '100', service: { 'dhcpv6-server': network('CAMS', '2001:db8:2') } }, blue: { table: '101' } } },
  interfaces: {
    ethernet: { eth1: { address: '2001:db8:1::1/64' }, eth2: { address: '2001:db8:2::1/64', vrf: 'red' } },
  },
}
const PATH = ['vrf', 'name', 'red', 'service', 'dhcpv6-server']

const queue = () => usePendingChangesStore.getState().changes
const queuedOps = () => queue().map((change) => change.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const click = async (name: string) => userEvent.click(await screen.findByRole('button', { name }))
const choice = () => screen.findByRole('combobox', { name: 'VRF' })

function load(config: Record<string, unknown>) {
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      const path = new URL(request.url).searchParams.get('path') ?? ''
      const data = path.split(',').reduce<unknown>((node, key) => (node as Record<string, unknown> | undefined)?.[key], config)
      return HttpResponse.json({ data: data ?? null })
    }),
  )
}

const open = (page: string) =>
  renderWithProviders(
    <Routes>
      <Route path="/service" element={<ServiceLayout />}>
        <Route path="dhcpv6-server" element={<DhcpServerPages />}>
          <Route path="networks" element={<Dhcpv6ServerPage />} />
          <Route path="networks/:name" element={<Dhcpv6NetworkPage />} />
          <Route path="leases" element={<Dhcpv6LeasesPage />} />
        </Route>
      </Route>
    </Routes>,
    { route: `/service/dhcpv6-server/${page}` },
  )

beforeEach(() => {
  loadClient('203.0.113.5')
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load(CONFIG)
  server.use(
    http.get('/api/dhcpv6/leases', ({ request }) => {
      const red = new URL(request.url).searchParams.get('vrf') === 'red'
      const lease = red ? { address: '2001:db8:2::100', pool: 'CAMS', hostname: 'dome1' } : { address: '2001:db8:1::100', pool: 'LAN', hostname: 'laptop' }
      return HttpResponse.json({
        leases: [{ delegated: false, device: '02:00:00:00:00:01', duid: '00:03:00:01', state: 'active', remaining: '', ...lease }],
      })
    }),
  )
})

it('has no choice without VRFs', async () => {
  load({ ...CONFIG, vrf: undefined })
  open('networks')
  expect(await screen.findByRole('link', { name: 'LAN' })).toHaveAttribute('href', '/service/dhcpv6-server/networks/LAN')
  expect(screen.queryByRole('combobox', { name: 'VRF' })).not.toBeInTheDocument()
})

it('shows the networks and leases of the chosen VRF, and makes one static there', async () => {
  open('networks')
  await userEvent.selectOptions(await choice(), 'red')
  expect(await screen.findByRole('row', { name: /CAMS .*1 of 10 leased/ })).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'LAN' })).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'CAMS' })).toHaveAttribute('href', '/service/dhcpv6-server/networks/CAMS?vrf=red')
  await userEvent.click(screen.getByRole('link', { name: 'Leases' }))
  await click('Make static 2001:db8:2::100')
  expect(screen.queryByText('laptop')).not.toBeInTheDocument()
  await click('Queue changes')
  const path = [...PATH, 'shared-network-name', 'CAMS', 'subnet', '2001:db8:2::/64', 'static-mapping', 'dome1']
  expect(queuedOps()).toEqual([
    { op: 'set', path: [...path, 'duid'], value: '00:03:00:01' },
    { op: 'set', path: [...path, 'ipv6-address'], value: '2001:db8:2::100', additive: true },
  ])
  expect(queue()[0].summary?.text ?? queue()[0].label).toContain('VRF red')
})

it('says what misses for delegated prefixes until there is a static route', async () => {
  const cams = { '2001:db8:2::/64': { 'subnet-id': '1', 'prefix-delegation': { prefix: { '2001:db8:9::': { 'prefix-length': '48' } } } } }
  const red = {
    table: '100',
    service: { 'dhcpv6-server': { 'listen-interface': 'eth2', 'shared-network-name': { CAMS: { interface: 'eth2', subnet: cams } } } },
  }
  const text = /networks behind 2001:db8:9::\/48\. .* turn on Don't add routes/
  load({ ...CONFIG, service: {}, vrf: { name: { red } } })
  const { unmount } = open('networks?vrf=red')
  expect(await screen.findByText(text)).toBeInTheDocument()
  unmount()
  const protocols = { static: { route6: { '2001:db8:9::/48': { 'next-hop': { '2001:db8:2::100': {} } } } } }
  load({ ...CONFIG, service: {}, vrf: { name: { red: { ...red, protocols } } } })
  open('networks?vrf=red')
  await screen.findByRole('link', { name: 'CAMS' })
  expect(screen.queryByText(text)).not.toBeInTheDocument()
})

it('says that VyOS rejects several interfaces in one network', async () => {
  const subnets = { '2001:db8:2::/64': { interface: 'eth2' }, '2001:db8:3::/64': { interface: 'eth3' } }
  const red = { service: { 'dhcpv6-server': { 'shared-network-name': { CAMS: { subnet: subnets } } } } }
  load({ ...CONFIG, vrf: { name: { red } } })
  open('networks?vrf=red')
  expect((await screen.findByText(/CAMS has several interfaces: eth2, eth3/)).closest('[role="alert"]')).toHaveTextContent('VyOS will reject')
})

it('says if problems cannot be known', async () => {
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      if (new URL(request.url).searchParams.get('path') === 'interfaces') return HttpResponse.json({ error: 'unreachable' }, { status: 502 })
    }),
  )
  open('networks?vrf=red')
  expect(await screen.findByText(/^Failed to load the interfaces and the other servers/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'CAMS' })).toBeInTheDocument()
})

it('switches the server of a VRF on, pauses it, and changes its settings', async () => {
  const { unmount } = open('networks?vrf=blue')
  await click('Switch on VRF blue DHCPv6 server')
  await fill(field('Name'), 'LAB')
  await fill(field('Subnet'), '2001:db8:3::/64')
  await fill(field('Or a prefix'), '2001:db8:3::/80')
  await click('Queue changes')
  const root = ['vrf', 'name', 'blue', 'service', 'dhcpv6-server', 'shared-network-name', 'LAB']
  expect(queuedOps().map(({ path }) => path.slice(0, root.length))).toEqual([root, root])
  unmount()
  usePendingChangesStore.setState({ changes: [] })

  open('networks?vrf=red')
  await click('Pause VRF red DHCPv6 server')
  await fill(field('Preference'), '7')
  await click('Queue changes')
  expect(queuedOps()).toEqual([
    { op: 'set', path: [...PATH, 'disable'] },
    { op: 'set', path: [...PATH, 'preference'], value: '7' },
  ])
})

it('changes a network, and suggests only interfaces of the VRF', async () => {
  open('networks/CAMS?vrf=red')
  expect(await screen.findByText(/CAMS has no interface, so devices directly on eth2 get no addresses from it. Choose eth2/)).toBeInTheDocument()
  expect(screen.getByText(/The DHCPv6 server of the router itself also answers devices here/)).toBeInTheDocument()
  const interfaces = screen.getByRole('combobox', { name: 'Interface' })
  await userEvent.click(interfaces)
  expect(await screen.findByRole('option', { name: 'eth2', hidden: true })).toBeInTheDocument()
  expect(screen.queryByRole('option', { name: 'eth1', hidden: true })).not.toBeInTheDocument()
  await fill(interfaces, 'eth2')
  await click('Queue changes')
  await click('Edit VRF red subnet 2001:db8:2::/64')
  const drawer = within(screen.getByRole('dialog'))
  await fill(drawer.getByRole('textbox', { name: 'ID' }), '9')
  await userEvent.click(drawer.getByRole('button', { name: 'Queue changes' }))
  const own = [...PATH, 'shared-network-name', 'CAMS']
  expect(queuedOps()).toEqual([
    { op: 'set', path: [...own, 'interface'], value: 'eth2' },
    { op: 'set', path: [...own, 'subnet', '2001:db8:2::/64', 'subnet-id'], value: '9' },
  ])
  expect(screen.queryByText(/CAMS has no interface/)).not.toBeInTheDocument()
  await click('Delete VRF red network CAMS')
  expect(queuedOps().at(-1)).toEqual({ op: 'delete', path: own })
  expect(await screen.findByRole('button', { name: 'Restore VRF red DHCPv6 network CAMS' })).toBeInTheDocument()
})
