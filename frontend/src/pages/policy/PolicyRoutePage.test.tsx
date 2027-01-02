import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { describeEntry } from '../../lib/describeChanges'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import PolicyRoutePage from './PolicyRoutePage'
import PolicyRoutesPage from './PolicyRoutesPage'

const CONFIG: Record<string, unknown> = {
  policy: {
    route: {
      LAN: {
        interface: 'eth1',
        rule: {
          '10': { destination: { address: '192.168.0.0/16' }, set: { table: 'main' } },
          '20': { description: 'TV', source: { address: '192.168.1.20' }, set: { table: '100' } },
          '30': { set: { table: '50', mark: '5' }, source: { geoip: { 'country-code': 'de' } } },
          '40': { action: 'drop', protocol: 'udp' },
          '50': { set: { dscp: '46' } },
        },
      },
      EMPTY: {},
    },
    route6: { LAN6: { interface: 'eth1', rule: { '10': { set: { vrf: 'red' } } } } },
  },
  protocols: { static: { table: { '100': { description: 'VPN', route: { '0.0.0.0/0': { interface: { wg0: {} } } } } } } },
  vrf: { name: { red: { table: '160' } } },
}
const path = (...rest: string[]) => ['policy', 'route', 'LAN', ...rest]
const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const summary = () => describeEntry(usePendingChangesStore.getState().changes)
const scope = () => (screen.queryByRole('dialog') ? within(screen.getByRole('dialog')) : screen)
const click = async (name: string) => userEvent.click((await scope().findAllByRole('button', { name }))[0])
const field = (name: string) => scope().getByRole('textbox', { name })
const choice = (name: string) => scope().getByRole('combobox', { name })
const cells = (region: string) =>
  within(screen.getByRole('region', { name: region }))
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        .slice(0, -1)
        .map((cell) => cell.textContent),
    )

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({ data: CONFIG[new URL(request.url).searchParams.get('path') ?? ''] ?? {} }),
    ),
  )
})

async function open(address: string) {
  renderWithProviders(
    <Routes>
      <Route path="/policy/routes" element={<PolicyRoutesPage />} />
      <Route path="/policy/routes/:family/:name" element={<PolicyRoutePage />} />
    </Routes>,
    { route: address },
  )
  // An empty table has a second one.
  await screen.findAllByRole('button', { name: /^(Add policy route|Add rule)$/ })
}

describe('PolicyRoutesPage', () => {
  it('lists the policies with their tables', async () => {
    await open('/policy/routes')
    await screen.findByText(/table 100 \(VPN\)/)
    const rows = screen.getAllByRole('row').slice(1)
    expect(rows.map((row) => within(row).getAllByRole('cell').slice(0, -1).map((cell) => cell.textContent))).toEqual([
      ['EMPTYNo interface', 'IPv4', '', '0', '', ''],
      ['LAN', 'IPv4', 'eth1', '5', 'table main, table 100 (VPN), table 50', ''],
      ['LAN6', 'IPv6', 'eth1', '1', 'VRF red', ''],
    ])
  })

  it('adds a policy with its interface', async () => {
    await open('/policy/routes')
    await click('Add policy route')
    await click('Queue changes')
    expect(screen.getByText('Enter a name.')).toBeInTheDocument()
    await fill(field('Name'), 'LAN')
    expect(screen.getByText('LAN already exists. Enter another one.')).toBeInTheDocument()
    await fill(field('Name'), 'GUESTS')
    await userEvent.type(choice('Interfaces'), 'eth2{Enter}')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: ['policy', 'route', 'GUESTS', 'interface'], value: 'eth2', additive: true },
    ])
    expect(summary()).toEqual({ kind: 'new', text: 'IPv4 policy route GUESTS' })
  })
})

describe('PolicyRoutePage', () => {
  it('shows where each rule sends the traffic, and which tables have no routes', async () => {
    await open('/policy/routes/ipv4/LAN')
    await screen.findByRole('region', { name: 'Routing tables' })
    expect(cells('Rules').map((row) => row.slice(0, 2))).toEqual([
      ['10', 'routetable main'],
      ['20', 'routetable 100 (VPN)'],
      ['30', 'routetable 50No routessets mark 5'],
      ['40', 'drop'],
      ['50', 'continuesets DSCP 46'],
    ])
    expect(cells('Rules')[2]).toContain('Germany')
    expect(cells('Routing tables')).toEqual([
      ['50No routes', '30', '', 'No routes: the traffic takes the normal route'],
      ['100 (VPN)', '20', '0.0.0.0/0: wg0', 'If the path of the default route is down, the traffic takes the normal route'],
    ])
    // VyOS looks for them in the wrong place.
    expect(screen.queryByRole('button', { name: 'Show hits' })).not.toBeInTheDocument()
    expect(screen.getByText(/If you reach this app through eth1/)).toBeInTheDocument()
  })

  it('adds the default route that a table lacks', async () => {
    await open('/policy/routes/ipv4/LAN')
    await click('Add route to table 50')
    expect(field('Destination')).toHaveValue('0.0.0.0/0')
    await click('Add interface')
    await fill(choice('Interface'), 'wg0')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: ['protocols', 'static', 'table', '50', 'route', '0.0.0.0/0', 'interface', 'wg0'] },
    ])
    expect(screen.queryByText('No routes')).not.toBeInTheDocument()
  })

  it('adds a rule for a device, and only offers what policies have', async () => {
    await open('/policy/routes/ipv4/LAN')
    await click('Add rule')
    expect(within(choice('Action')).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'none', 'accept', 'drop', 'reject', 'return',
    ])
    for (const missing of ['Inbound interface', 'Look up a route for', 'Translated by NAT']) {
      expect(scope().queryByRole('combobox', { name: missing })).not.toBeInTheDocument()
    }
    await click('Queue changes')
    expect(scope().getByText(/Enter a table, or choose/)).toBeInTheDocument()

    await fill(choice('Routing table'), '100')
    expect(scope().getByText(/Table 100 \(VPN\)\. If the path/)).toBeInTheDocument()
    await fill(choice('VRF'), 'red')
    expect(scope().getByText("Can't be combined with a VRF.")).toBeInTheDocument()
    await fill(choice('VRF'), '')
    await click('Source')
    await fill(field('Address'), '192.168.1.30')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('rule', '60', 'set', 'table'), value: '100' },
      { op: 'set', path: path('rule', '60', 'source', 'address'), value: '192.168.1.30' },
    ])
    expect(summary()).toEqual({ kind: 'new', text: 'IPv4 policy route LAN rule 60' })
  })

  it('warns about a rule that catches the local networks', async () => {
    await open('/policy/routes/ipv4/EMPTY')
    expect(screen.getByText(/does nothing yet/)).toBeInTheDocument()
    await click('Add rule')
    await fill(choice('Routing table'), '7')
    expect(scope().getByText(/other local networks and to the router itself/)).toBeInTheDocument()
    expect(scope().getByText(/No routes: the traffic takes the normal route/)).toBeInTheDocument()
    await fill(choice('Routing table'), 'main')
    expect(scope().getByText(/traffic to the router itself doesn't arrive/)).toBeInTheDocument()
    await fill(choice('Routing table'), '7')
    await click('Destination')
    await fill(field('Address'), '!192.168.0.0/16')
    expect(scope().queryByText(/other local networks/)).not.toBeInTheDocument()
    await fill(field('Address'), '')
    await click('Countries (GeoIP)')
    await userEvent.type(choice('Countries'), 'gb{Enter}')
    expect(scope().queryByText(/other local networks/)).not.toBeInTheDocument()
    await userEvent.click(scope().getByRole('checkbox', { name: 'Match everything except these' }))
    expect(scope().getByText(/other local networks/)).toBeInTheDocument()
    // Neither exists for policy routes.
    expect(scope().queryByRole('combobox', { name: 'Remote group' })).not.toBeInTheDocument()
    expect(scope().queryByRole('button', { name: /^Remember addresses/ })).not.toBeInTheDocument()
  })

  it('checks what VyOS is strict about here', async () => {
    await open('/policy/routes/ipv6/LAN6')
    await click('Add rule')
    await click('ICMP and TCP flags')
    await fill(choice('ICMPv6 type'), 'echo-request')
    expect(scope().getByText('An ICMP type or code needs icmpv6.')).toBeInTheDocument()
    await fill(choice('Protocol'), 'ipv6-icmp')
    expect(scope().getByText('An ICMP type or code needs icmpv6.')).toBeInTheDocument()
    await fill(choice('Protocol'), 'icmpv6')
    expect(scope().queryByText(/needs icmpv6/)).not.toBeInTheDocument()
    await fill(choice('ICMPv6 type'), '')
    await fill(choice('Protocol'), '6')
    await click('Destination')
    await fill(field('Port'), '80')
    expect(scope().getByText('Ports need tcp, udp or tcp_udp.')).toBeInTheDocument()
    await click('Change matching packets')
    await fill(field('Set TCP MSS'), '1360')
    expect(scope().getByText(/Needs the TCP flag syn/)).toBeInTheDocument()
  })

  it('moves a rule with everything that the form does not know', async () => {
    await open('/policy/routes/ipv4/LAN')
    expect(screen.queryByRole('button', { name: 'Renumber rules' })).not.toBeInTheDocument()
    await click('Move up IPv4 policy route LAN rule 30')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: path('rule', '30') },
      { op: 'set', path: path('rule', '15', 'set', 'table'), value: '50' },
      { op: 'set', path: path('rule', '15', 'set', 'mark'), value: '5' },
      { op: 'set', path: path('rule', '15', 'source', 'geoip', 'country-code'), value: 'de' },
    ])
  })

  it('only speaks of moving rules, and only if there are several', async () => {
    await open('/policy/routes/ipv4/LAN')
    await click('Delete IPv4 policy route LAN rule 10')
    expect(screen.getByText('Commit or discard the queued rule changes before you move rules.')).toBeInTheDocument()
    await click('Restore IPv4 policy route LAN rule 10')
    await click('Move up IPv4 policy route LAN rule 30')
    expect(screen.getByText(/^The rules have new numbers/)).toHaveTextContent(
      'Commit or discard that before you add, edit, delete or move rules. Comments that were added to them on the command line get lost.',
    )
  })

  it('says nothing about moving a single rule', async () => {
    await open('/policy/routes/ipv6/LAN6')
    await click('Edit IPv6 policy route LAN6 rule 10')
    await fill(field('Description'), 'changed')
    await click('Queue changes')
    expect(queuedOps()).toHaveLength(1)
    expect(screen.queryByText(/before you/)).not.toBeInTheDocument()
  })

  it('names the interface that the user is connected through', async () => {
    server.use(
      http.get('/api/config/tree', ({ request }) => {
        const path = new URL(request.url).searchParams.get('path') ?? ''
        return HttpResponse.json({ data: path === 'interfaces' ? { ethernet: { eth1: {} } } : (CONFIG[path] ?? {}) })
      }),
      http.get('/api/interfaces', () =>
        HttpResponse.json({
          interfaces: [{ name: 'eth1', addresses: [{ address: window.location.hostname, prefixLength: 24, scope: 'global' }] }],
        }),
      ),
    )
    await open('/policy/routes/ipv4/LAN')
    expect(await screen.findByText(/You are connected to this app through eth1\. If a rule/)).toBeInTheDocument()
    await click('Delete IPv4 policy route LAN rule 10')
    expect(await scope().findByText(/makes an exception for your traffic/)).toBeInTheDocument()
  })
})
