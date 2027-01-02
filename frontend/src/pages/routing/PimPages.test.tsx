import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import Pim6Page from './Pim6Page'
import PimPage from './PimPage'

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const click = async (name: string) => userEvent.click(await screen.findByRole('button', { name }))
const dialog = () => within(screen.getByRole('dialog'))
const queueDrawer = () => userEvent.click(dialog().getByRole('button', { name: 'Queue changes' }))
const text = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const path = (...rest: string[]) => ['protocols', 'pim', ...rest]
const rowsOf = async (name: string) =>
  within(await screen.findByRole('region', { name }))
    .getAllByRole('row')
    .map((row) => row.textContent)

function load(protocols: object, policy: object = {}) {
  const data: Record<string, unknown> = { interfaces: { ethernet: { eth0: {}, eth1: {}, eth2: {} } }, policy, protocols }
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      const path = new URL(request.url).searchParams.get('path')
      return HttpResponse.json({ data: path ? (data[path] ?? null) : data })
    }),
  )
}
const status = (version: string, body: object) =>
  server.use(
    http.get(`/api/protocols/${version}/status`, () =>
      HttpResponse.json({ running: true, neighbors: [], rendezvousPoints: [], groups: [], ...body }),
    ),
  )

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
})

it('is switched on with an interface, and explains the rendezvous point', async () => {
  load({})
  renderWithProviders(<PimPage />)
  expect(await screen.findByRole('link', { name: 'IGMP proxy' })).toHaveAttribute('href', '/protocols/igmp-proxy')
  expect(screen.queryByText(/There is no rendezvous point/)).not.toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Static multicast routes' })).not.toBeInTheDocument()
  await click('Switch on PIM')
  expect(screen.getByText(/^If your firewall blocks by default, add rules that accept: the protocols pim and igmp/)).toBeInTheDocument()
  await fill(choice('Interface'), 'eth9')
  expect(choice('Interface')).toHaveAccessibleDescription('There is no interface eth9.')
  await fill(choice('Interface'), 'eth1')
  await userEvent.click(screen.getByRole('checkbox', { name: /passive/ }))
  await queueDrawer()
  expect(queuedOps()).toEqual([
    { op: 'set', path: path('interface', 'eth1', 'igmp') },
    { op: 'set', path: path('interface', 'eth1', 'passive') },
  ])
  expect(await screen.findByText(/There is no rendezvous point/)).toHaveTextContent('232.0.0.0/8')

  await click('Add rendezvous point')
  expect(screen.getByText('224.0.0.0/4')).toBeInTheDocument()
  await click('Queue changes')
  expect(text('Address')).toHaveAccessibleDescription('Enter an address.')
  await fill(text('Address'), '192.0.2.1')
  await click('Queue changes')
  expect(queuedOps().at(-1)).toEqual({
    op: 'set',
    path: path('rp', 'address', '192.0.2.1', 'group'),
    value: '224.0.0.0/4',
    additive: true,
  })
  expect(screen.queryByText(/There is no rendezvous point/)).not.toBeInTheDocument()
})

it('says before the commit what VyOS rejects', async () => {
  load({ pim: { interface: { eth1: {} } }, 'igmp-proxy': { interface: { eth0: { role: 'upstream' }, eth2: {} } } })
  renderWithProviders(<PimPage />)
  expect(await screen.findByText(/VyOS runs only one of them. Pause or remove/)).toBeInTheDocument()
  await click('Delete PIM interface eth1')
  expect(screen.getByText(/PIM needs an interface/)).toBeInTheDocument()
})

it('shows neighbors, groups and rendezvous points', async () => {
  load({ pim: { interface: { eth1: {}, eth2: { igmp: { version: '2', join: { '239.9.9.9': {} } }, passive: {} } } } })
  status('pim', {
    neighbors: [{ address: '192.0.2.2', interface: 'eth1', uptime: '00:04:37' }],
    rendezvousPoints: [
      { address: '192.0.2.1', groups: '239.0.0.0/8', interface: 'eth1', self: true, learned: false },
      { address: '192.0.2.9', groups: '238.0.0.0/8', interface: '', self: false, learned: true },
    ],
    groups: [
      { interface: 'eth2', address: '239.1.1.1' },
      { interface: 'eth1', address: '239.1.1.1' },
    ],
  })
  renderWithProviders(<PimPage />)
  expect(await screen.findByText('239.1.1.1')).toBeInTheDocument()
  expect(await rowsOf('Live status')).toEqual([
    'Neighbor▲InterfaceThere for',
    '192.0.2.2eth100:04:37',
    'Rendezvous point▲GroupsState',
    '192.0.2.1239.0.0.0/8This router ',
    '192.0.2.9Announced by a router238.0.0.0/8No route PIM has to run on the interface that leads to it',
  ])
  expect((await rowsOf('Interfaces')).slice(1)).toEqual([
    'eth1none',
    'eth2can ask for groups (IGMPv2)no other routers, always receives 239.9.9.9',
  ])
  // Another router has announced one.
  expect(screen.queryByText(/There is no rendezvous point/)).not.toBeInTheDocument()
})

it('says if it has stopped', async () => {
  load({ pim: { interface: { eth1: {} } } })
  status('pim', { running: false })
  renderWithProviders(<PimPage />)
  expect(await screen.findByText(/PIM has stopped/)).toBeInTheDocument()
})

it('changes interfaces', async () => {
  load({ pim: { interface: { eth1: { igmp: {} } } } })
  renderWithProviders(<PimPage />)
  await click('Edit PIM interface eth1')
  await userEvent.click(dialog().getByRole('button', { name: 'IGMP options' }))
  await fill(text('Ask devices every (seconds)'), '5')
  expect(text('Ask devices every (seconds)')).toBeInvalid()
  await fill(text('Time to answer (tenths of a second)'), '40')
  expect(text('Ask devices every (seconds)')).toBeValid()
  await userEvent.click(dialog().getByRole('button', { name: 'Add group' }))
  await fill(text('Group'), '10.1.1.1')
  expect(text('Group')).toHaveAccessibleDescription(/not a multicast address/)
  await fill(text('Group'), '239.1.1.1')
  await userEvent.click(dialog().getByRole('button', { name: 'Other routers' }))
  await userEvent.click(screen.getByRole('checkbox', { name: 'Watch neighbors with BFD' }))
  await fill(choice('BFD profile'), 'fast')
  await queueDrawer()
  const at = path('interface', 'eth1')
  expect(queuedOps()).toEqual([
    { op: 'set', path: [...at, 'igmp', 'query-interval'], value: '5' },
    { op: 'set', path: [...at, 'igmp', 'query-max-response-time'], value: '40' },
    { op: 'set', path: [...at, 'bfd'] },
    { op: 'set', path: [...at, 'bfd', 'profile'], value: 'fast' },
    { op: 'set', path: [...at, 'igmp', 'join', '239.1.1.1'] },
  ])
})

it('says what missing prefix lists do', async () => {
  load({ pim: { interface: { eth1: {} } } }, { 'prefix-list': { SSM: {} } })
  renderWithProviders(<PimPage />)
  await click('Filters')
  await fill(choice('Senders allowed here'), 'NONE')
  expect(choice('Senders allowed here')).toHaveAccessibleDescription(/no IPv4 prefix list NONE.*No sender is accepted/)
  await fill(choice('Groups with a certain sender'), 'SSM')
  await click('Queue changes')
  expect(queuedOps()).toEqual([
    { op: 'set', path: path('ssm', 'prefix-list'), value: 'SSM' },
    { op: 'set', path: path('register-accept-list', 'prefix-list'), value: 'NONE' },
  ])
})

it('says that there is no rendezvous point only if it knows', async () => {
  load({ pim: { interface: { eth1: {} } } })
  let answer = () => {}
  const waiting = new Promise<void>((resolve) => (answer = resolve))
  const body = { running: true, neighbors: [], rendezvousPoints: [], groups: [] }
  server.use(http.get('/api/protocols/pim/status', async () => (await waiting, HttpResponse.json(body))))
  const { unmount } = renderWithProviders(<PimPage />)
  await screen.findByRole('region', { name: 'Interfaces' })
  expect(screen.queryByText(/There is no rendezvous point/)).not.toBeInTheDocument()
  answer()
  expect(await screen.findByText(/There is no rendezvous point/)).toBeInTheDocument()
  unmount()

  server.use(http.get('/api/protocols/pim/status', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
  renderWithProviders(<PimPage />)
  expect(await screen.findByText(/Failed to load the status of PIM/)).toBeInTheDocument()
  expect(screen.queryByText(/There is no rendezvous point/)).not.toBeInTheDocument()
})

it('can bring back the only multicast route', async () => {
  load({ static: { mroute: { '10.20.0.0/16': { interface: { eth2: {} } } } } })
  renderWithProviders(<PimPage />)
  await click('Delete multicast route 10.20.0.0/16')
  await click('Restore multicast route 10.20.0.0/16')
  expect(queuedOps()).toEqual([])
})

it('has static multicast routes, also without PIM', async () => {
  load({ static: { mroute: { '10.20.0.0/16': { 'next-hop': { '192.0.2.1': {} }, interface: { eth2: { distance: '10' } } } } } })
  renderWithProviders(<PimPage />)
  expect((await rowsOf('Static multicast routes')).slice(1)).toEqual(['10.20.0.0/16192.0.2.1eth2, distance 10'])
  await click('Add multicast route')
  await fill(text('Address range of the senders'), '10.30.0.0/16')
  await queueDrawer()
  expect(choice('Router or interface')).toHaveAccessibleDescription(/Fill this in/)
  await fill(choice('Router or interface'), 'eth1')
  await queueDrawer()
  expect(queuedOps()).toEqual([{ op: 'set', path: ['protocols', 'static', 'mroute', '10.30.0.0/16', 'interface', 'eth1'] }])
})

it('has only what VyOS knows for IPv6', async () => {
  load({ pim6: { interface: { eth1: {} } }, 'igmp-proxy': { interface: { eth0: { role: 'upstream' }, eth2: {} } } })
  status('pim6', {})
  renderWithProviders(<Pim6Page />)
  expect(await screen.findByText(/There is no rendezvous point/)).toHaveTextContent('ff3x::/32')
  expect(screen.queryByText(/VyOS will reject/)).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Paths' })).not.toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Static multicast routes' })).not.toBeInTheDocument()
  await click('Edit PIM for IPv6 interface eth1')
  await userEvent.click(dialog().getByRole('button', { name: 'Other routers' }))
  expect(screen.queryByRole('checkbox', { name: 'Watch neighbors with BFD' })).not.toBeInTheDocument()
  await userEvent.click(dialog().getByRole('button', { name: 'MLD options' }))
  // VyOS commits it, but the routing service ignores it.
  await fill(text('Ask devices every (seconds)'), '10')
  expect(text('Ask devices every (seconds)')).toBeValid()
  expect(text('Ask devices every (seconds)')).toHaveAccessibleDescription(/longer than 10 seconds/)
})
