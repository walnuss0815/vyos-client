import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { invalidateConfigQueries } from '../../lib/invalidateConfigQueries'
import { queueChanges, usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import { BgpPages } from './BgpLayout'
import BgpNeighborsPage from './BgpNeighborsPage'
import BgpNetworksPage from './BgpNetworksPage'
import BgpPeerGroupsPage from './BgpPeerGroupsPage'
import BgpSettingsPage from './BgpSettingsPage'

const BGP = {
  'system-as': '64512',
  parameters: { 'router-id': '192.0.2.1' },
  neighbor: {
    '192.0.2.10': { 'peer-group': 'UPSTREAM', description: 'Second provider' },
    '192.0.2.2': { 'remote-as': '64513', shutdown: {}, password: '••••', 'address-family': { 'ipv4-unicast': {} } },
  },
  'peer-group': {
    UPSTREAM: {
      'remote-as': '64514',
      'address-family': { 'ipv6-unicast': { 'route-map': { import: 'IN' }, 'prefix-list': { export: 'OWN6' } } },
    },
  },
  'address-family': {
    'ipv4-unicast': { network: { '198.51.100.0/24': {} }, redistribute: { static: { metric: '100' } } },
  },
}
const POLICY = {
  'route-map': { IN: {}, OUT: {} },
  'prefix-list': { OWN: {} },
  'prefix-list6': { OWN6: {} },
}
const path = (...rest: string[]) => ['protocols', 'bgp', ...rest]

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const queue = async () =>
  userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Queue changes' }))
const cells = (name: string) =>
  within(screen.getByRole('region', { name }))
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        .slice(0, -1)
        .map((cell) => cell.textContent),
    )
const load = (protocols: unknown, others: Record<string, unknown> = {}) =>
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      const trees: Record<string, unknown> = { protocols, policy: POLICY, ...others }
      return HttpResponse.json({ data: trees[new URL(request.url).searchParams.get('path') ?? ''] ?? {} })
    }),
  )

function render(page: 'neighbors' | 'peer-groups' | 'networks' | 'settings', root?: string[]) {
  return renderWithProviders(
    <Routes>
      <Route element={<BgpPages root={root} />}>
        <Route path="neighbors" element={<BgpNeighborsPage />} />
        <Route path="peer-groups" element={<BgpPeerGroupsPage />} />
        <Route path="networks" element={<BgpNetworksPage />} />
        <Route path="settings" element={<BgpSettingsPage />} />
      </Route>
    </Routes>,
    { route: `/${page}` },
  )
}

const live = (name: string, state: object) => ({ name, remoteAs: 64513, state: 'Idle', shutDown: false, families: [], ...state })
const showStates = (...neighbors: object[]) =>
  server.use(http.get('/api/protocols/bgp/neighbors', () => HttpResponse.json({ neighbors })))
/** Name, state and prefixes of each neighbor. */
const states = () => cells('Neighbors').map((row) => [row[0], row[1], row[6]])

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load({ bgp: BGP })
})

async function openForm(page: Parameters<typeof render>[0], button: string) {
  render(page)
  await userEvent.click(await screen.findByRole('button', { name: button }))
  await screen.findByRole('dialog')
}

describe('the pages of BGP', () => {
  it('shows neighbors with what they get from their group, and what is not filtered', async () => {
    render('neighbors')
    await screen.findByText('192.0.2.2')
    expect(cells('Neighbors')).toEqual([
      ['192.0.2.2Shut downNo filter', '', '64513', '', 'IPv4', '', '', ''],
      ['192.0.2.10', '', '64514 (from the group)', 'UPSTREAM', 'IPv6', 'IPv6 in: IN; IPv6 out: OWN6', '', 'Second provider'],
    ])
  })

  it('shows groups, networks and settings on pages of their own', async () => {
    const { unmount } = render('peer-groups')
    await screen.findByText('UPSTREAM')
    expect(cells('Peer groups')).toEqual([['UPSTREAM', '64514', 'IPv6', 'IPv6 in: IN; IPv6 out: OWN6', '']])
    unmount()

    const networks = render('networks')
    await screen.findByText('198.51.100.0/24')
    expect(cells('Networks')).toEqual([['198.51.100.0/24', '', '']])
    expect(cells('Redistribution, IPv4')).toEqual([['static', '100', '']])
    networks.unmount()

    render('settings')
    expect(await screen.findByRole('textbox', { name: 'System AS' })).toHaveValue('64512')
    expect(field('Router ID')).toHaveValue('192.0.2.1')
    expect(screen.queryByRole('textbox', { name: 'Cluster ID' })).not.toBeInTheDocument()
  })

  it('switches BGP on, and takes a neighbor before the commit', async () => {
    load(null)
    render('neighbors')
    await userEvent.click(await screen.findByRole('button', { name: 'Switch on BGP' }))
    await click('Queue changes')
    expect(screen.getByText('Enter the AS number.')).toBeInTheDocument()
    await fill(field('System AS'), '64512')
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'set', path: path('system-as'), value: '64512' }])

    await click('Add neighbor')
    await fill(choice('Address or interface'), '192.0.2.2')
    await fill(choice('Remote AS'), '64513')
    expect(screen.getByText(/no IPv4 or IPv6 routes are exchanged/i)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Exchange IPv4 routes' }))
    expect(screen.queryByText(/routes are exchanged/i)).not.toBeInTheDocument()
    await queue()
    expect(queuedOps().slice(1)).toEqual([
      { op: 'set', path: path('neighbor', '192.0.2.2', 'remote-as'), value: '64513' },
      { op: 'set', path: path('neighbor', '192.0.2.2', 'address-family', 'ipv4-unicast') },
    ])
    expect(cells('Neighbors')).toEqual([['192.0.2.2No filterNew', '', '64513', '', 'IPv4', '', '', '']])
  })

  it('removes BGP only after a confirmation', async () => {
    render('neighbors')
    await userEvent.click(await screen.findByRole('button', { name: 'Remove BGP' }))
    expect(queuedOps()).toEqual([])
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getByText(/all bgp sessions end/i)).toBeInTheDocument()
    await userEvent.click(dialog.getByRole('button', { name: 'Remove' }))
    expect(queuedOps()).toEqual([{ op: 'delete', path: path() }])
    expect(screen.getByRole('button', { name: 'Restore BGP' })).toBeInTheDocument()
  })

  it('edits a neighbor that has its remote AS from the group', async () => {
    await openForm('neighbors', 'Edit BGP neighbor 192.0.2.10')
    await fill(field('Description'), 'Backup')
    await queue()
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('neighbor', '192.0.2.10', 'description'), value: 'Backup' },
    ])
  })

  it('asks for the remote AS exactly where VyOS wants it', async () => {
    await openForm('neighbors', 'Add neighbor')
    await fill(choice('Address or interface'), '192.0.2.3')
    await queue()
    expect(screen.getByText('Enter the remote AS.')).toBeInTheDocument()
    await fill(choice('Remote AS'), '64514')
    await userEvent.selectOptions(choice('Peer group'), 'UPSTREAM')
    expect(screen.getByText(/leave this empty: UPSTREAM already has remote AS 64514/i)).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
  })

  it('keeps, replaces and removes a password without showing it', async () => {
    await openForm('neighbors', 'Edit BGP neighbor 192.0.2.2')
    const password = screen.getByLabelText('Password')
    expect(password).toHaveValue('')
    await fill(password, 'my secret')
    expect(screen.getByText("Can't contain spaces.")).toBeInTheDocument()
    await fill(password, 'secret')
    await queue()
    expect(queuedOps()).toEqual([{ op: 'set', path: path('neighbor', '192.0.2.2', 'password'), value: 'secret' }])
  })

  it('warns before it deletes a group that is in use', async () => {
    render('peer-groups')
    await userEvent.click(await screen.findByRole('button', { name: 'Delete BGP peer group UPSTREAM' }))
    expect(await screen.findByText(/Used by 192.0.2.10\. VyOS rejects/)).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
  })

  it('adds networks of both families and deletes one', async () => {
    await openForm('networks', 'Add networks')
    await userEvent.type(choice('Prefixes'), '198.51.100.0/24{Enter}')
    expect(screen.getByText('198.51.100.0/24: 198.51.100.0/24 already exists.')).toBeInTheDocument()
    await userEvent.type(choice('Prefixes'), '{Backspace}203.0.113.0/24{Enter}2001:db8::/32{Enter}')
    await queue()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await click('Delete BGP network 198.51.100.0/24')
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('address-family', 'ipv4-unicast', 'network', '203.0.113.0/24') },
      { op: 'set', path: path('address-family', 'ipv6-unicast', 'network', '2001:db8::/32') },
      { op: 'delete', path: path('address-family', 'ipv4-unicast', 'network', '198.51.100.0/24') },
    ])
  })

  it('redistributes a source that the family has', async () => {
    await openForm('networks', 'Add source to Redistribution, IPv6')
    expect(within(choice('Source')).queryByRole('option', { name: 'ospf' })).not.toBeInTheDocument()
    await queue()
    expect(screen.getByText('Choose a source.')).toBeInTheDocument()
    await userEvent.selectOptions(choice('Source'), 'ospfv3')
    await fill(field('Metric'), '50')
    await queue()
    const source = path('address-family', 'ipv6-unicast', 'redistribute', 'ospfv3')
    expect(queuedOps()).toEqual([
      { op: 'set', path: source },
      { op: 'set', path: [...source, 'metric'], value: '50' },
    ])
  })

  it('does not add a source twice', async () => {
    await openForm('networks', 'Add source to Redistribution, IPv4')
    await userEvent.selectOptions(choice('Source'), 'static')
    expect(screen.getByText('static is already redistributed.')).toBeInTheDocument()
  })
})

describe('the form of a neighbor', () => {
  const note = () => screen.queryByRole('alert', { name: 'Without a filter' })

  it('has filters for each direction, and says what happens without', async () => {
    await openForm('neighbors', 'Edit BGP neighbor 192.0.2.2')
    expect(note()).toHaveTextContent(/accepts every route.*gets every BGP route/)
    await fill(choice('Route map for receiving'), 'IN')
    expect(note()).not.toHaveTextContent(/accepts every route/)
    await fill(choice('Prefix list for announcing'), 'NOPE')
    expect(screen.getByText('There is no IPv4 prefix list NOPE.')).toBeInTheDocument()
    await fill(choice('Prefix list for announcing'), 'OWN')
    expect(note()).not.toBeInTheDocument()
    await queue()
    const family = path('neighbor', '192.0.2.2', 'address-family', 'ipv4-unicast')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...family, 'route-map', 'import'], value: 'IN' },
      { op: 'set', path: [...family, 'prefix-list', 'export'], value: 'OWN' },
    ])
  })

  it('says that nothing is exchanged if the settings require a filter', async () => {
    load({ bgp: { ...BGP, parameters: { 'ebgp-requires-policy': {} } } })
    await openForm('neighbors', 'Edit BGP neighbor 192.0.2.2')
    expect(note()).toHaveTextContent(/no received routes are accepted.*nothing is announced/)
    await fill(choice('Remote AS'), '64512')
    expect(note()).not.toBeInTheDocument()
  })

  it('shows what comes from the group', async () => {
    await openForm('neighbors', 'Edit BGP neighbor 192.0.2.10')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Own settings for IPv6 routes' }))
    expect(choice('Route map for receiving')).toHaveAttribute('placeholder', 'IN (from the group)')
    expect(note()).not.toBeInTheDocument()
  })

  it('warns before the session restarts, but not for a filter', async () => {
    await openForm('neighbors', 'Edit BGP neighbor 192.0.2.2')
    await fill(choice('Route map for receiving'), 'IN')
    expect(screen.queryByText(/this restarts the session/i)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Timers, BFD and restart' }))
    await userEvent.selectOptions(choice('Graceful restart'), 'On')
    expect(screen.getByText(/this restarts the session/i)).toBeInTheDocument()
  })

  it('warns before the session ends, unless there is none', async () => {
    render('neighbors')
    await userEvent.click(await screen.findByRole('button', { name: 'Edit BGP neighbor 192.0.2.10' }))
    await click('Connection')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Shut down' }))
    expect(screen.getByText(/this ends the session, and its routes are gone/i)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Shut down' }))
    expect(screen.queryByText(/this ends the session/i)).not.toBeInTheDocument()
    await click('Cancel')

    await click('Delete BGP neighbor 192.0.2.10')
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getByText(/this ends the session, and its routes are gone/i)).toBeInTheDocument()
    await userEvent.click(dialog.getByRole('button', { name: 'Cancel' }))
    expect(queuedOps()).toEqual([])
    await click('Delete BGP neighbor 192.0.2.2')
    expect(queuedOps()).toEqual([{ op: 'delete', path: path('neighbor', '192.0.2.2') }])
  })

  it('rejects options that only neighbors in another AS can have', async () => {
    await openForm('neighbors', 'Edit BGP neighbor 192.0.2.2')
    await click('Next hop and AS path, IPv4')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Remove private AS numbers' }))
    await userEvent.click(screen.getByRole('checkbox', { name: "Replace the neighbor's AS number" }))
    expect(screen.queryByText('Not possible for a neighbor in your own AS.')).not.toBeInTheDocument()
    await fill(choice('Remote AS'), 'internal')
    expect(screen.getAllByText('Not possible for a neighbor in your own AS.')).toHaveLength(2)
  })

  it('shows at the peer group that it makes an external neighbor a reflector client', async () => {
    const REFLECTING = { 'address-family': { 'ipv4-unicast': { 'route-reflector-client': {} } } }
    load({ bgp: { ...BGP, 'peer-group': { CLIENTS: REFLECTING } } })
    await openForm('neighbors', 'Edit BGP neighbor 192.0.2.2')
    await userEvent.selectOptions(choice('Peer group'), 'CLIENTS')
    expect(screen.getByText(/CLIENTS makes its neighbors route reflector clients/)).toBeInTheDocument()
    await fill(choice('Remote AS'), '64512')
    expect(screen.queryByText(/CLIENTS makes its neighbors/)).not.toBeInTheDocument()
  })

  it('rejects what VyOS rejects', async () => {
    await openForm('neighbors', 'Edit BGP neighbor 192.0.2.2')
    await userEvent.click(screen.getByRole('checkbox', { name: /Shut down/ }))
    await fill(field('Multihop TTL'), '2')
    await fill(field('Maximum distance in hops'), '2')
    expect(screen.getByText('Not possible together with the maximum distance.')).toBeInTheDocument()
    await click('Reflection, communities and more paths, IPv4')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Route reflector client' }))
    expect(screen.getByText('Only possible for a neighbor in your own AS.')).toBeInTheDocument()
    await click('Timers, BFD and restart')
    await fill(field('Hold time (seconds)'), '2')
    expect(screen.getByText('Enter 0, or at least 3.')).toBeInTheDocument()
    expect(screen.getByText(/no effect without each other/)).toBeInTheDocument()
    await queue()
    expect(queuedOps()).toEqual([])
  })
})

describe('the form of a peer group', () => {
  it('warns before the sessions of its neighbors end', async () => {
    await openForm('peer-groups', 'Edit BGP peer group UPSTREAM')
    await click('Connection')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Shut down' }))
    expect(screen.getByText(/ends the sessions of all neighbors in the group/)).toBeInTheDocument()
  })

  it('keeps the remote AS that neighbors and listen ranges need', async () => {
    load({ bgp: { ...BGP, listen: { range: { '192.0.2.128/25': { 'peer-group': 'UPSTREAM' } } } } })
    await openForm('peer-groups', 'Edit BGP peer group UPSTREAM')
    await fill(choice('Remote AS'), '')
    expect(screen.getByText('Enter the remote AS. It is needed by 192.0.2.10, a listen range.')).toBeInTheDocument()
    await fill(choice('Remote AS'), '64515')
    expect(screen.queryByText(/It is needed by/)).not.toBeInTheDocument()
  })

  it('takes no remote AS or reflection that its neighbors rule out', async () => {
    const neighbor = { '192.0.2.4': { 'remote-as': '64513', 'peer-group': 'EMPTY' } }
    load({ bgp: { ...BGP, neighbor, 'peer-group': { EMPTY: { 'address-family': { 'ipv4-unicast': {} } } } } })
    await openForm('peer-groups', 'Edit BGP peer group EMPTY')
    await click('Reflection, communities and more paths, IPv4')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Route reflector client' }))
    expect(screen.getByText('Only possible for neighbors in your own AS, unlike 192.0.2.4.')).toBeInTheDocument()
    await fill(choice('Remote AS'), 'external')
    expect(screen.getByText('Only possible for neighbors in your own AS.')).toBeInTheDocument()
    expect(screen.getByText(/^Leave this empty, .* out of the group: 192\.0\.2\.4\.$/)).toBeInTheDocument()
  })
})

describe('networks', () => {
  it('takes over the routes of another table with a route map', async () => {
    await openForm('networks', 'Add source to Redistribution, IPv4')
    await userEvent.selectOptions(choice('Source'), 'another routing table')
    await queue()
    expect(screen.getByText('Enter the number of the table.')).toBeInTheDocument()
    await fill(field('Table'), '100')
    await fill(choice('Route map'), 'LATER')
    expect(screen.getByText(/There is no route map LATER\. Until there is one, no routes are taken over\./)).toBeInTheDocument()
    await queue()
    const source = path('address-family', 'ipv4-unicast', 'redistribute', 'table', '100')
    expect(queuedOps()).toEqual([
      { op: 'set', path: source },
      { op: 'set', path: [...source, 'route-map'], value: 'LATER' },
    ])
  })

  it('sums up networks and changes one of them', async () => {
    await openForm('networks', 'Add summary')
    await fill(field('Prefix'), '198.51.0.0/16')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Only announce the summary' }))
    await queue()
    await click('Edit BGP network 198.51.100.0/24')
    await fill(choice('Route map'), 'OUT')
    await queue()
    const family = path('address-family', 'ipv4-unicast')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...family, 'aggregate-address', '198.51.0.0/16', 'summary-only'] },
      { op: 'set', path: [...family, 'network', '198.51.100.0/24', 'route-map'], value: 'OUT' },
    ])
    expect(cells('Summaries')).toEqual([['198.51.0.0/16New', 'hidden', '']])
  })

  it('takes over routes of a VRF, but not together with a VPN', async () => {
    render('networks')
    const form = within(await screen.findByRole('form', { name: 'BGP VRF and VPN settings' }))
    await userEvent.click(form.getByRole('button', { name: 'IPv4 routes' }))
    await userEvent.type(form.getByRole('combobox', { name: 'Take over routes from VRFs' }), 'red{Enter}')
    await userEvent.click(form.getByRole('checkbox', { name: 'Accept routes from VPNs' }))
    expect(form.getByText(/not possible together with the settings for VPNs/i)).toBeInTheDocument()
    await userEvent.click(form.getByRole('checkbox', { name: 'Accept routes from VPNs' }))
    await userEvent.click(form.getByRole('button', { name: 'Queue changes' }))
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('address-family', 'ipv4-unicast', 'import', 'vrf'), value: 'red', additive: true },
    ])
  })
})

describe('settings', () => {
  it('warns that all sessions restart, and needs all distances', async () => {
    render('settings')
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Log when a session starts or ends' }))
    expect(screen.queryByText(/restarts all sessions/)).not.toBeInTheDocument()
    await fill(field('Router ID'), '192.0.2.9')
    expect(screen.getByText(/restarts all sessions/)).toBeInTheDocument()

    await click('Distances')
    await fill(field('Other ASes, IPv4'), '30')
    expect(screen.getAllByText('VyOS needs all three.')).toHaveLength(2)
    await click('Queue changes')
    expect(queuedOps()).toEqual([])
    await fill(field('Own AS, IPv4'), '200')
    await fill(field('Own routes, IPv4'), '200')
    await click('Queue changes')
    expect(queuedOps().map(({ path }) => path.at(-1))).toEqual(['router-id', 'log-neighbor-changes', 'external', 'internal', 'local'])
  })

  it('says which sessions restart, and checks the limits of dampening', async () => {
    render('settings')
    await userEvent.click(await screen.findByRole('button', { name: 'Route reflector' }))
    await fill(field('Cluster ID'), '192.0.2.3')
    expect(screen.getByText(/restarts the sessions with neighbors in your own AS\./)).toBeInTheDocument()

    await click('Dampening of unstable routes')
    await fill(field('Ignore above (points)'), '700')
    await fill(field('Use again below (points)'), '750')
    expect(screen.getByText('Can\'t be lower than "Use again below".')).toBeInTheDocument()
    await fill(field('Ignore above (points)'), '750')
    expect(screen.queryByText(/Can't be lower than/)).not.toBeInTheDocument()
  })

  it('needs a group with a remote AS for a listen range, and protects it from deletion', async () => {
    load({ bgp: { ...BGP, 'peer-group': { UPSTREAM: { 'remote-as': 'external' }, EMPTY: {} } } })
    const { unmount } = render('settings')
    await userEvent.click(await screen.findByRole('button', { name: 'Neighbors without an entry' }))
    await click('Add listen range')
    await fill(field('Network'), '192.0.2.0/24')
    await userEvent.selectOptions(choice('Peer group'), 'EMPTY')
    expect(screen.getByText('Set a remote AS in the group first.')).toBeInTheDocument()
    await userEvent.selectOptions(choice('Peer group'), 'UPSTREAM')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('listen', 'range', '192.0.2.0/24', 'peer-group'), value: 'UPSTREAM' },
    ])
    unmount()

    render('peer-groups')
    await userEvent.click(await screen.findByRole('button', { name: 'Delete BGP peer group UPSTREAM' }))
    expect(await screen.findByText(/a listen range\. VyOS rejects/)).toBeInTheDocument()
  })
})

describe('BGP and VRFs', () => {
  const VRF = { name: { blue: { protocols: { bgp: { 'system-as': '64512' } } } } }

  it('says that the BGP of a VRF needs that of the router', async () => {
    load({ bgp: BGP }, { vrf: VRF })
    queueChanges([{ op: 'delete', path: path() }], { kind: 'deleted', text: 'BGP' })
    render('neighbors')
    expect(await screen.findByText(/as long as a VRF uses BGP: blue\./)).toBeInTheDocument()
  })

  it('says so in general if the VRFs can not be loaded', async () => {
    server.use(
      http.get('/api/config/tree', ({ request }) =>
        new URL(request.url).searchParams.get('path') === 'vrf'
          ? HttpResponse.json({ error: 'unreachable' }, { status: 502 })
          : HttpResponse.json({ data: { bgp: BGP } }),
      ),
    )
    render('neighbors')
    await screen.findByText('192.0.2.2')
    expect(screen.queryByText(/Failed to load the VRFs/)).not.toBeInTheDocument()
    act(() => queueChanges([{ op: 'delete', path: path() }], { kind: 'deleted', text: 'BGP' }))
    expect(await screen.findByText(/Failed to load the VRFs\. .* as long as one of them uses BGP\./)).toBeInTheDocument()
  })

  it('changes the BGP of a VRF at its own place', async () => {
    const root = ['vrf', 'name', 'blue', 'protocols']
    load({ bgp: BGP }, { [root.join(',')]: { bgp: { 'system-as': '64512', neighbor: { '192.0.2.77': { 'remote-as': '1' } } } } })
    const { unmount } = render('neighbors', root)
    await screen.findByText('192.0.2.77')
    expect(screen.queryByText('192.0.2.2')).not.toBeInTheDocument()
    await click('Delete BGP neighbor 192.0.2.77')
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }))
    expect(queuedOps()).toEqual([{ op: 'delete', path: [...root, 'bgp', 'neighbor', '192.0.2.77'] }])
    unmount()

    render('settings', root)
    await userEvent.click(await screen.findByRole('button', { name: 'Sessions' }))
    expect(screen.getByRole('checkbox', { name: 'Shut down all sessions' })).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: /Waiting messages/ })).not.toBeInTheDocument()
  })
})

describe('the live state of the BGP neighbors', () => {
  it('shows the state, the prefixes and why a session is down', async () => {
    const families = [
      { name: 'ipv4Unicast', received: 948213, sent: 2 },
      { name: 'ipv6Unicast', received: 0 },
      { name: 'l2VpnEvpn', received: 1, sent: 0 },
    ]
    const examples: [object, string, string][] = [
      [
        { state: 'Established', upFor: '1d02h33m', families },
        'Established for 1d02h33m',
        'IPv4: 948,213 received, 2 sent; IPv6: 0 received; l2VpnEvpn: 1 received, 0 sent',
      ],
      [{ state: 'Active', lastReset: 'Hold Timer Expired' }, 'Connecting Active, last reset: Hold Timer Expired', ''],
      [{ state: 'OpenSent' }, 'Connecting OpenSent', ''],
      [{ state: 'Idle', shutDown: true }, 'Shut down ', ''],
      [{ state: 'Clearing' }, 'Unknown Clearing', ''],
      [{ state: '' }, 'Unknown ', ''],
    ]
    for (const [state, text, prefixes] of examples) {
      showStates(live('192.0.2.10', state))
      const { unmount } = render('neighbors')
      await waitFor(() =>
        expect(states()).toEqual([
          ['192.0.2.2Shut downNo filter', '', ''],
          ['192.0.2.10', text, prefixes],
        ]),
      )
      unmount()
    }
  })

  it('finds a neighbor however its IPv6 address is written', async () => {
    load({ bgp: { 'system-as': '64512', neighbor: { '2001:DB8:0:0::2': { 'remote-as': '64513' } } } })
    showStates(live('2001:db8::2', { state: 'Connect' }))
    render('neighbors')
    await screen.findByText('Connect')
    expect(states()).toEqual([['2001:DB8:0:0::2', 'Connecting Connect', '']])
    expect(screen.queryByRole('region', { name: 'Other live neighbors' })).not.toBeInTheDocument()
  })

  it('lists neighbors from a listen range separately, and none that is only queued', async () => {
    showStates(live('192.0.2.2', { state: 'Active' }), live('192.0.2.77', { state: 'Established', upFor: '00:01:38' }))
    queueChanges([{ op: 'set', path: path('neighbor', '192.0.2.77', 'remote-as'), value: '64513' }], {
      kind: 'new',
      text: 'neighbor',
    })
    render('neighbors')
    const others = within(await screen.findByRole('region', { name: 'Other live neighbors' }))
    expect(others.getAllByRole('row')).toHaveLength(2)
    expect(others.getByRole('row', { name: /192.0.2.77 Established for 00:01:38 64513/ })).toBeInTheDocument()
    expect(states()).toContainEqual(['192.0.2.77New', '', ''])
  })

  it('waits for the new answer after a commit', async () => {
    showStates(live('192.0.2.2', { state: 'Active' }), live('192.0.2.10', { state: 'Active' }))
    const { queryClient } = render('neighbors')
    await waitFor(() => expect(screen.getAllByText('Connecting')).toHaveLength(2))

    let answer = () => {}
    const answered = new Promise<void>((resolve) => (answer = resolve))
    load({ bgp: { ...BGP, neighbor: { '192.0.2.10': {}, '192.0.2.3': {} } } })
    server.use(
      http.get('/api/protocols/bgp/neighbors', async () => {
        await answered
        return HttpResponse.json({ neighbors: [live('192.0.2.3', { state: 'Connect' }), live('192.0.2.10', { state: 'Active' })] })
      }),
    )
    act(() => invalidateConfigQueries(queryClient))
    await screen.findByText('192.0.2.3')
    expect(states()).toEqual([
      ['192.0.2.3', '', ''],
      ['192.0.2.10', 'Connecting Active', ''],
    ])
    expect(screen.queryByText('192.0.2.2')).not.toBeInTheDocument()
    answer()
    expect(await screen.findByText('Connect')).toBeInTheDocument()
  })

  it('keeps the configuration usable without the state', async () => {
    server.use(http.get('/api/protocols/bgp/neighbors', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    render('neighbors')
    expect(await screen.findByText('Failed to load the state of the neighbors.')).toBeInTheDocument()
    expect(states()).toEqual([
      ['192.0.2.2Shut downNo filter', '', ''],
      ['192.0.2.10', '', ''],
    ])
    expect(screen.getByRole('button', { name: 'Edit BGP neighbor 192.0.2.10' })).toBeEnabled()
  })

  it('does not ask for a state without BGP on the router', async () => {
    const asked = vi.fn()
    server.use(http.get('/api/protocols/bgp/neighbors', () => (asked(), HttpResponse.json({ neighbors: [] }))))
    load({ static: {} })
    queueChanges([{ op: 'set', path: path('system-as'), value: '64512' }], { kind: 'new', text: 'BGP' })
    render('neighbors')
    await screen.findByRole('region', { name: 'Neighbors' })
    expect(asked).not.toHaveBeenCalled()
  })
})
