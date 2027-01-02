import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, it } from 'vitest'
import { describeEntry } from '../../lib/describeChanges'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { loadClient } from '../../test/client'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import FailoverPage from './FailoverPage'

const hop = (name: string, metric: string, target: string) => ({ interface: name, metric, check: { target: { [target]: {} } } })
const PROTOCOLS = {
  static: { route: { '10.70.0.0/16': { blackhole: {} } } },
  failover: {
    route: {
      '0.0.0.0/0': {
        'next-hop': { '192.0.2.1': hop('eth0', '1', '192.0.2.1'), '203.0.113.1': hop('eth2', '3', '203.0.113.1') },
        'dhcp-interface': { eth1: { metric: '2', check: { target: { '198.51.100.1': {} } } } },
      },
      '10.70.0.0/16': { 'next-hop': { '192.0.2.70': hop('eth0', '1', '10.70.0.1') } },
    },
  },
}
const INTERFACES = { ethernet: { eth0: { address: 'dhcp' }, eth1: { address: 'dhcp', 'dhcp-options': { 'no-default-route': {} } } } }
const path = (destination: string, ...rest: string[]) => ['protocols', 'failover', 'route', destination, ...rest]

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const click = (name: string) =>
  userEvent.click(within(screen.queryByRole('dialog') ?? document.body).getByRole('button', { name }))
const gateway = (n: number) => within(screen.getByRole('group', { name: `gateway ${n}` }))
const addTarget = async (n: number, address: string) => {
  await fill(gateway(n).getByRole('combobox', { name: 'Addresses to check' }), address)
  await userEvent.keyboard('{Enter}')
}
const row = (text: string) => screen.getByRole('row', { name: new RegExp(text) })

function mockConfig(protocols: object) {
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      const data = { protocols, interfaces: INTERFACES }
      return HttpResponse.json({ data: data[new URL(request.url).searchParams.get('path') as keyof typeof data] ?? null })
    }),
  )
}

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  mockConfig(PROTOCOLS)
  server.use(
    http.get('/api/interfaces', () =>
      HttpResponse.json({
        measuredAt: 0,
        interfaces: [{ name: 'eth1', addresses: [{ family: 'inet', address: '198.51.100.20', prefixLen: 24, scope: 'global' }] }],
      }),
    ),
    http.get('/api/routes/kernel', () =>
      HttpResponse.json({
        routes: [
          { prefix: '0.0.0.0/0', gateway: '192.0.2.1', interface: 'eth0', metric: 1, selected: true },
          { prefix: '0.0.0.0/0', gateway: '198.51.100.1', interface: 'eth1', metric: 2, selected: false },
        ],
      }),
    ),
  )
})

it('shows the gateways in order with their state, and what comes after them', async () => {
  renderWithProviders(<FailoverPage />)
  await screen.findByText('In use')
  expect(row('^0.0.0.0/0')).toHaveTextContent(
    /In use192\.0\.2\.1 on eth0, ping 192\.0\.2\.1ReadyDHCP gateway on eth1, ping 198\.51\.100\.1Not available203\.0\.113\.1 on eth2, ping 203\.0\.113\.1/,
  )
  expect(await screen.findByText('the default route of eth0')).toBeInTheDocument()
  expect(row('^10.70.0.0/16')).toHaveTextContent('the static route, which drops the traffic')
  expect(await within(row('^10.70.0.0/16')).findByText('Check needs a route')).toBeInTheDocument()
  expect(within(row('^0.0.0.0/0')).queryByText('Check needs a route')).not.toBeInTheDocument()
})

it('adds a second line in one go, with the routes that the checks need', async () => {
  mockConfig({})
  renderWithProviders(<FailoverPage />)
  await userEvent.click((await screen.findAllByRole('button', { name: 'Add failover route' }))[0])
  expect(field('Destination')).toHaveValue('0.0.0.0/0')
  expect(screen.getByText(/this is the default route/i)).toBeInTheDocument()

  await fill(gateway(1).getByRole('textbox', { name: 'Address' }), '192.0.2.1')
  await fill(gateway(1).getByRole('combobox', { name: 'On interface' }), 'eth0')
  await addTarget(1, '1.1.1.1')
  await userEvent.selectOptions(gateway(2).getByRole('combobox', { name: 'Gateway' }), 'dhcp-interface')
  await fill(gateway(2).getByRole('combobox', { name: 'Interface with DHCP' }), 'eth1')
  await addTarget(2, '8.8.8.8')
  expect(screen.getByRole('checkbox', { name: 'Also add static routes to 1.1.1.1, 8.8.8.8' })).toBeChecked()
  await click('Queue changes')

  const base = path('0.0.0.0/0')
  expect(queuedOps()).toEqual([
    { op: 'set', path: [...base, 'next-hop', '192.0.2.1', 'interface'], value: 'eth0' },
    { op: 'set', path: [...base, 'next-hop', '192.0.2.1', 'metric'], value: '1' },
    { op: 'set', path: [...base, 'next-hop', '192.0.2.1', 'check', 'target', '1.1.1.1'] },
    { op: 'set', path: [...base, 'dhcp-interface', 'eth1', 'metric'], value: '2' },
    { op: 'set', path: [...base, 'dhcp-interface', 'eth1', 'check', 'target', '8.8.8.8'] },
    { op: 'set', path: ['protocols', 'static', 'route', '1.1.1.1/32', 'next-hop', '192.0.2.1', 'interface'], value: 'eth0' },
    { op: 'set', path: ['protocols', 'static', 'route', '8.8.8.8/32', 'dhcp-interface'], value: 'eth1', additive: true },
  ])
  expect(describeEntry(usePendingChangesStore.getState().changes).text).toBe(
    'failover route 0.0.0.0/0, static routes to 1.1.1.1, 8.8.8.8',
  )
  expect(row('^0.0.0.0/0')).toHaveTextContent('New')
  expect(screen.queryByText('Not available')).not.toBeInTheDocument()

  await click('Delete failover route 0.0.0.0/0')
  const dialog = await screen.findByRole('dialog')
  expect(dialog).toHaveTextContent('These static routes for its checks stay: 1.1.1.1/32, 8.8.8.8/32.')
  expect(dialog).not.toHaveTextContent('This is the default route')
  await click('Delete')
  expect(queuedOps().map(({ path }) => path[1])).toEqual(['static', 'static'])
})

it('checks the input and warns about what VyOS accepts but does not use', async () => {
  renderWithProviders(<FailoverPage />)
  await userEvent.click(await screen.findByRole('button', { name: 'Add failover route' }))
  await click('Queue changes')
  expect(screen.getByText('Enter a destination.')).toBeInTheDocument()
  expect(gateway(1).getAllByText('Enter an address.')).toHaveLength(2)
  expect(gateway(1).getByText('Enter an interface.')).toBeInTheDocument()

  const [one] = [gateway(1)]
  await userEvent.selectOptions(one.getByRole('combobox', { name: 'Check with' }), 'tcp')
  expect(one.getByText('Enter a port.')).toBeInTheDocument()
  await fill(one.getByRole('textbox', { name: 'Order' }), '2')
  expect(one.getByText(/has the same order/)).toBeInTheDocument()
  await fill(one.getByRole('textbox', { name: 'Order' }), '20')
  expect(one.getByText(/never uses this gateway/)).toBeInTheDocument()
  await fill(one.getByRole('combobox', { name: 'On interface' }), 'pppoe0')
  expect(one.getByText(/Enter any address/)).toBeInTheDocument()
  await userEvent.click(one.getByRole('button', { name: 'More options' }))
  await fill(one.getByRole('textbox', { name: 'Pause (seconds)' }), '60')
  expect(one.getByText(/gives up/)).toBeInTheDocument()
  await addTarget(1, '1.1.1.1')
  await fill(one.getByRole('combobox', { name: 'Interface for 1.1.1.1' }), 'eth0')
  expect(one.getByText('Not possible with TCP. Leave it empty.')).toBeInTheDocument()
  await userEvent.selectOptions(gateway(2).getByRole('combobox', { name: 'Gateway' }), 'dhcp-interface')
  await fill(gateway(2).getByRole('combobox', { name: 'Interface with DHCP' }), 'eth9')
  expect(gateway(2).getByText(/eth9 doesn't get its address with DHCP/)).toBeInTheDocument()
  expect(queuedOps()).toEqual([])
})

it('changes a route without touching anything else', async () => {
  renderWithProviders(<FailoverPage />)
  await userEvent.click(await screen.findByRole('button', { name: 'Edit failover route 10.70.0.0/16' }))
  expect(gateway(1).getByRole('textbox', { name: 'Address' })).toHaveAttribute('readonly')
  expect(await screen.findByRole('checkbox', { name: 'Also add static routes to 10.70.0.1' })).not.toBeChecked()
  await userEvent.selectOptions(gateway(1).getByRole('combobox', { name: 'Check with' }), 'arp')
  await click('Queue changes')
  expect(queuedOps()).toEqual([
    { op: 'set', path: path('10.70.0.0/16', 'next-hop', '192.0.2.70', 'check', 'type'), value: 'arp' },
  ])
})

it('asks before it deletes the default route, but not another one', async () => {
  renderWithProviders(<FailoverPage />)
  await userEvent.click(await screen.findByRole('button', { name: 'Delete failover route 10.70.0.0/16' }))
  expect(queuedOps()).toEqual([{ op: 'delete', path: path('10.70.0.0/16') }])
  await screen.findByText('the default route of eth0')
  await click('Delete failover route 0.0.0.0/0')
  expect(await screen.findByText(/uses the default route of eth0\. It can lose its internet access/)).toBeInTheDocument()
  await click('Delete')
  expect(queuedOps()).toHaveLength(2)
})

it('stays usable without the live state', async () => {
  server.use(http.get('/api/routes/kernel', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
  renderWithProviders(<FailoverPage />)
  expect(await screen.findByText('Failed to load which gateways are in use.')).toBeInTheDocument()
  expect(row('^0.0.0.0/0')).toHaveTextContent('192.0.2.1 on eth0')
  expect(screen.queryByText('Not available')).not.toBeInTheDocument()
})

it('offers no routes for the checks as long as the networks are unknown', async () => {
  server.use(http.get('/api/interfaces', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
  renderWithProviders(<FailoverPage />)
  expect(await screen.findByText(/Failed to load the networks of the interfaces/)).toBeInTheDocument()
  expect(screen.queryByText('Check needs a route')).not.toBeInTheDocument()
  await click('Add failover route')
  await fill(field('Destination'), '10.80.0.0/16')
  await click('Remove gateway 2')
  await fill(gateway(1).getByRole('textbox', { name: 'Address' }), '192.0.2.1')
  await fill(gateway(1).getByRole('combobox', { name: 'On interface' }), 'eth0')
  await addTarget(1, '192.0.2.77')
  expect(screen.queryByRole('checkbox', { name: /Also add static routes/ })).not.toBeInTheDocument()
  await click('Queue changes')
  expect(queuedOps().every(({ path }) => path[1] === 'failover')).toBe(true)
})

it('asks in general if the addresses of the own device could not be loaded', async () => {
  mockConfig({ ...PROTOCOLS, static: { route: { '10.70.0.0/16': { 'next-hop': { '192.0.2.9': {} } } } } })
  server.use(http.get('/api/access-addresses', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
  renderWithProviders(<FailoverPage />)
  await screen.findByText('the default route of eth0')
  await click('Edit failover route 10.70.0.0/16')
  expect(await screen.findByText(/not known whether the router reaches your own device/)).toBeInTheDocument()
  await click('Cancel')
  await click('Delete failover route 10.70.0.0/16')
  expect(await screen.findByRole('dialog')).toHaveTextContent(/not known whether the router reaches your own device/)
  expect(queuedOps()).toEqual([])
})

it('asks in general about the route to the own device if the router has VRFs, where it can be too', async () => {
  loadClient('10.70.3.4', { clientRoute: '10.70.0.0/16' })
  renderWithProviders(<FailoverPage />)
  await screen.findByText('the default route of eth0')
  await click('Edit failover route 10.70.0.0/16')
  expect(await screen.findByText(/not known whether the router reaches your own device/)).toBeInTheDocument()
  expect(screen.queryByText(/leads to your own device/)).not.toBeInTheDocument()
  await click('Cancel')
  await click('Delete failover route 10.70.0.0/16')
  const dialog = await screen.findByRole('dialog')
  expect(dialog).toHaveTextContent(/not known whether the router reaches your own device/)
  expect(dialog).not.toHaveTextContent(/The router reaches your own device/)
})

it('asks about a route in a VRF that can lead to the own device', async () => {
  const protocols = { failover: { route: { '10.70.0.0/16': PROTOCOLS.failover.route['10.70.0.0/16'] } } }
  const config: Record<string, unknown> = { vrf: { name: { red: { table: '160', protocols } } }, 'vrf,name,red,protocols': protocols }
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({ data: config[new URL(request.url).searchParams.get('path') ?? ''] ?? null }),
    ),
  )
  loadClient('10.70.3.4')
  renderWithProviders(<FailoverPage />, { route: '/protocols/failover?vrf=red' })
  await userEvent.click(await screen.findByRole('button', { name: 'Delete failover route 10.70.0.0/16 in VRF red' }))
  expect(await screen.findByRole('dialog')).toHaveTextContent(/not known whether the router reaches your own device/)
  expect(queuedOps()).toEqual([])
})

it('names the static routes that stay, and the way to the own device', async () => {
  const over = { 'next-hop': { '192.0.2.70': {} } }
  mockConfig({
    ...PROTOCOLS,
    static: { route: { '10.70.0.0/16': { 'next-hop': { '192.0.2.9': { disable: {} } } }, '10.70.0.1/32': over } },
  })
  server.use(
    http.get('/api/access-addresses', () =>
      HttpResponse.json({ client: '10.70.3.4', clientRoute: '10.70.0.0/16', clientInterface: 'eth0', clientGateways: [], gateways: [], incomplete: false }),
    ),
  )
  renderWithProviders(<FailoverPage />)
  await screen.findByText('the default route of eth0')
  // All paths of the static route are disabled.
  expect(row('^10.70.0.0/16')).toHaveTextContent('a route to a larger network')
  await click('Edit failover route 10.70.0.0/16')
  expect(await screen.findByText(/leads to your own device \(10\.70\.3\.4\)/)).toBeInTheDocument()
  await click('Cancel')
  await click('Delete failover route 10.70.0.0/16')
  const dialog = await screen.findByRole('dialog')
  expect(dialog).toHaveTextContent(/reaches your own device \(10\.70\.3\.4\).*checks stay: 10\.70\.0\.1\/32\./)
})
