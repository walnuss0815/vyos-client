import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { loadClient } from '../../test/client'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import DhcpClassesPage from './DhcpClassesPage'
import DhcpDnsUpdatesPage from './DhcpDnsUpdatesPage'
import DhcpLeasesPage from './DhcpLeasesPage'
import DhcpNetworkPage from './DhcpNetworkPage'
import DhcpNetworksPage from './DhcpNetworksPage'
import DhcpServerPages from './DhcpServerPages'
import ServiceLayout from './ServiceLayout'

const network = (name: string, id: string, address: string) => ({
  'shared-network-name': {
    [name]: {
      subnet: {
        [`${address}.0/24`]: { 'subnet-id': id, range: { 0: { start: `${address}.100`, stop: `${address}.109` } } },
      },
    },
  },
})
const RED = {
  'dhcp-server': {
    ...network('CAMS', '7', '198.51.100'),
    'client-class': { DOME: { 'vendor-class-id': { value: 'dome' } } },
    'dynamic-dns-update': { 'tsig-key': { updates: { algorithm: 'sha256', secret: '••••••••' } } },
  },
}
const CONFIG: Record<string, unknown> = {
  service: { 'dhcp-server': network('LAN', '1', '192.0.2') },
  vrf: { name: { red: { table: '100', service: RED }, blue: { table: '101' } } },
  interfaces: {
    ethernet: { eth1: { address: '192.0.2.1/24' }, eth2: { address: '198.51.100.1/24', vrf: 'red' }, eth3: { vrf: 'blue' } },
  },
}
const PATH = ['vrf', 'name', 'red', 'service', 'dhcp-server']

const queue = () => usePendingChangesStore.getState().changes
const queuedOps = () => queue().map((change) => change.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const choice = () => screen.findByRole('combobox', { name: 'VRF' })
const link = (name: string) => screen.getByRole('link', { name })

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
        <Route path="dhcp-server" element={<DhcpServerPages />}>
          <Route path="networks" element={<DhcpNetworksPage />} />
          <Route path="networks/:name" element={<DhcpNetworkPage />} />
          <Route path="classes" element={<DhcpClassesPage />} />
          <Route path="dns-updates" element={<DhcpDnsUpdatesPage />} />
          <Route path="leases" element={<DhcpLeasesPage />} />
        </Route>
      </Route>
    </Routes>,
    { route: `/service/dhcp-server/${page}` },
  )

beforeEach(() => {
  loadClient('203.0.113.5')
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load(CONFIG)
  server.use(
    http.get('/api/dhcp/leases', ({ request }) => {
      const red = new URL(request.url).searchParams.get('vrf') === 'red'
      const lease = red
        ? { ipAddress: '198.51.100.100', pool: 'CAMS', hostname: 'dome1', subnet: '198.51.100.0/24' }
        : { ipAddress: '192.0.2.100', pool: 'LAN', hostname: 'laptop', subnet: '192.0.2.0/24' }
      return HttpResponse.json({
        leases: [{ macAddress: '02:00:00:00:00:01', state: 'active', leaseStart: '', leaseEnd: '', remaining: '', origin: '', ...lease }],
      })
    }),
  )
})

it('has no choice without VRFs', async () => {
  load({ ...CONFIG, vrf: undefined })
  open('networks')
  expect(await screen.findByRole('link', { name: 'LAN' })).toHaveAttribute('href', '/service/dhcp-server/networks/LAN')
  expect(screen.queryByRole('combobox', { name: 'VRF' })).not.toBeInTheDocument()
})

it('shows the networks and leases of the chosen VRF, and stays there from tab to tab', async () => {
  open('networks')
  await userEvent.selectOptions(await choice(), 'red')
  expect(await screen.findByRole('row', { name: /CAMS .*1 of 10 leased/ })).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'LAN' })).not.toBeInTheDocument()
  expect(link('CAMS')).toHaveAttribute('href', '/service/dhcp-server/networks/CAMS?vrf=red')
  await userEvent.click(link('Leases'))
  expect(await screen.findByText('dome1')).toBeInTheDocument()
  expect(screen.queryByText('laptop')).not.toBeInTheDocument()
  await userEvent.selectOptions(await choice(), '')
  expect(await screen.findByText('laptop')).toBeInTheDocument()
})

it('makes a lease static in the VRF', async () => {
  open('leases?vrf=red')
  await userEvent.click(await screen.findByRole('button', { name: 'Make static 198.51.100.100' }))
  await click('Queue changes')
  const path = [...PATH, 'shared-network-name', 'CAMS', 'subnet', '198.51.100.0/24', 'static-mapping', 'dome1']
  expect(queuedOps()).toEqual([
    { op: 'set', path: [...path, 'mac'], value: '02:00:00:00:00:01' },
    { op: 'set', path: [...path, 'ip-address'], value: '198.51.100.100' },
  ])
  expect(queue()[0].summary?.text ?? queue()[0].label).toContain('VRF red')
})

it('switches on the server of a VRF', async () => {
  open('networks?vrf=blue')
  await userEvent.click(await screen.findByRole('button', { name: 'Switch on VRF blue DHCP server' }))
  await fill(field('Name'), 'LAB')
  await fill(field('Subnet'), '203.0.113.0/24')
  await fill(field('First address'), '203.0.113.10')
  await fill(field('Last address'), '203.0.113.19')
  await click('Queue changes')
  const root = ['vrf', 'name', 'blue', 'service', 'dhcp-server', 'shared-network-name', 'LAB', 'subnet', '203.0.113.0/24']
  expect(queuedOps().map(({ path }) => path.slice(0, root.length))).toEqual(Array(3).fill(root))
})

// Otherwise, VyOS gives the devices the domain of the other network.
it.each(['networks', 'networks?vrf=red'])('suggests an ID that no other server uses on %s', async (page) => {
  open(page)
  await screen.findByRole('row', { name: /leased/ })
  await click('Add network')
  expect(field('ID')).toHaveValue('8')
})

it('does so for another subnet of a network too', async () => {
  load({ ...CONFIG, service: { 'dhcp-server': network('LAN', '12', '192.0.2') } })
  open('networks/CAMS?vrf=red')
  await screen.findByRole('row', { name: /198.51.100.0/ })
  await userEvent.click(screen.getByRole('button', { name: 'Add subnet' }))
  expect(field('ID')).toHaveValue('13')
})

it('says if problems cannot be known', async () => {
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      if (new URL(request.url).searchParams.get('path') === 'interfaces') return HttpResponse.json({ error: 'unreachable' }, { status: 502 })
    }),
  )
  open('networks?vrf=red')
  expect(await screen.findByText(/^Failed to load the interfaces and the other servers/)).toBeInTheDocument()
})

it('changes a network, and leads back to those of the VRF', async () => {
  open('networks/CAMS?vrf=red')
  await userEvent.click(await screen.findByRole('checkbox', { name: 'Authoritative' }))
  await click('Queue changes')
  await click('Disable VRF red subnet 198.51.100.0/24')
  const own = [...PATH, 'shared-network-name', 'CAMS']
  expect(queuedOps()).toEqual([
    { op: 'set', path: [...own, 'authoritative'] },
    { op: 'set', path: [...own, 'subnet', '198.51.100.0/24', 'disable'] },
  ])
  await click('Delete VRF red network CAMS')
  expect(queuedOps().at(-1)).toEqual({ op: 'delete', path: own })
  expect(await screen.findByRole('button', { name: 'Restore VRF red DHCP network CAMS' })).toBeInTheDocument()
})

it('pauses the server of the VRF only', async () => {
  open('networks?vrf=red')
  await userEvent.click(await screen.findByRole('button', { name: 'Pause VRF red DHCP server' }))
  expect(queuedOps()).toEqual([{ op: 'set', path: [...PATH, 'disable'] }])
  expect(screen.getByText('Paused')).toBeInTheDocument()
})

it('suggests only interfaces of the VRF, and says what is different there', async () => {
  open('networks?vrf=red')
  await userEvent.click(await screen.findByRole('checkbox', { name: 'Names of the devices in DNS' }))
  expect(screen.getByText(/VyOS doesn't add the domain of the network/)).toBeInTheDocument()
  await click('Where the server answers, and its log')
  await userEvent.click(screen.getByRole('combobox', { name: 'Only on these interfaces' }))
  expect((await screen.findAllByRole('option', { hidden: true })).map((option) => option.textContent)).toEqual(
    expect.arrayContaining(['eth2']),
  )
  expect(screen.queryByRole('option', { name: 'eth1', hidden: true })).not.toBeInTheDocument()
})

it('warns if the address of the VRF exists twice', async () => {
  load({ ...CONFIG, interfaces: { ethernet: { eth2: { address: '198.51.100.1/24', vrf: 'red' }, eth3: { address: '198.51.100.1/24', vrf: 'blue' } } } })
  open('networks?vrf=red')
  const alert = await screen.findByText('Devices can stay without an address')
  expect(alert.closest('[role="alert"]')).toHaveTextContent('eth3 in VRF blue has the address 198.51.100.1 too')
})

it('changes classes and DNS updates of the VRF, and never shows a secret', async () => {
  const { unmount } = open('classes?vrf=red')
  await userEvent.click(await screen.findByRole('button', { name: 'Edit VRF red client class DOME' }))
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('checkbox', { name: 'Disable this class' }))
  await click('Queue changes')
  expect(queuedOps()).toEqual([{ op: 'set', path: [...PATH, 'client-class', 'DOME', 'disable'] }])
  unmount()
  usePendingChangesStore.setState({ changes: [] })

  open('dns-updates?vrf=red')
  await userEvent.click(await screen.findByRole('button', { name: 'Edit VRF red DNS update key updates' }))
  expect(screen.getByLabelText(/^Secret/)).toHaveValue('')
  await fill(screen.getByLabelText(/^Secret/), 'bmV3LXNlY3JldA==')
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Queue changes' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(queuedOps()).toEqual([
    { op: 'set', path: [...PATH, 'dynamic-dns-update', 'tsig-key', 'updates', 'secret'], value: 'bmV3LXNlY3JldA==' },
  ])
  expect(document.body.innerHTML).not.toContain('bmV3LXNlY3JldA==')
})
