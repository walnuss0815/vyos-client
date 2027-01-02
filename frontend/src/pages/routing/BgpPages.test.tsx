import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { invalidateConfigQueries } from '../../lib/invalidateConfigQueries'
import { queueChanges, usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders, routerHas } from '../../test/testUtils'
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
// An empty list has its add button twice.
const click = (name: string) => userEvent.click(screen.getAllByRole('button', { name })[0])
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

function render(page: 'neighbors' | 'peer-groups' | 'networks' | 'settings', vrf?: string) {
  return renderWithProviders(
    <Routes>
      <Route element={<BgpPages />}>
        <Route path="neighbors" element={<BgpNeighborsPage />} />
        <Route path="peer-groups" element={<BgpPeerGroupsPage />} />
        <Route path="networks" element={<BgpNetworksPage />} />
        <Route path="settings" element={<BgpSettingsPage />} />
      </Route>
    </Routes>,
    { route: `/${page}${vrf ? `?vrf=${vrf}` : ''}` },
  )
}

const live = (name: string, state: object) => ({ name, vrf: '', remoteAs: 64513, state: 'Idle', shutDown: false, families: [], ...state })
const showStates = (...neighbors: object[]) =>
  server.use(http.get('/api/protocols/bgp/neighbors', () => HttpResponse.json({ neighbors })))
/** Name, state and prefixes of each neighbor: the lines below its families. */
const states = () =>
  within(screen.getByRole('region', { name: 'Neighbors' }))
    .getAllByRole('row')
    .slice(1)
    .map((row) => {
      const [name, state, , routes] = within(row).getAllByRole('cell')
      return [name.textContent, state.textContent, [...routes.querySelectorAll('.block')].map((line) => line.textContent).join('; ')]
    })

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load({ bgp: BGP })
})

async function openForm(page: Parameters<typeof render>[0], button: string) {
  render(page)
  await userEvent.click((await screen.findAllByRole('button', { name: button }))[0])
  await screen.findByRole('dialog')
}

describe('the pages of BGP', () => {
  it('shows neighbors with what they get from their group, and what is not filtered', async () => {
    render('neighbors')
    await screen.findByText('192.0.2.2')
    expect(cells('Neighbors')).toEqual([
      ['192.0.2.2Shut downNo filter', '', '64513', 'IPv4', '', ''],
      ['192.0.2.10', '', '64514 (from the group)Group UPSTREAM', 'IPv6', 'IPv6 in: IN; IPv6 out: OWN6', 'Second provider'],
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
    expect(cells('IPv4 redistribution')).toEqual([['static', '100', '']])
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
    expect(cells('Neighbors')).toEqual([['192.0.2.2No filterNew', '', '64513', 'IPv4', '', '']])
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
    expect(screen.getByText('Leave out the spaces.')).toBeInTheDocument()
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
    await openForm('networks', 'Add network')
    await userEvent.type(choice('Prefixes'), '198.51.100.0/24{Enter}')
    expect(screen.getByText('198.51.100.0/24: 198.51.100.0/24 already exists. Enter another one.')).toBeInTheDocument()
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
    await openForm('networks', 'Add source to IPv6 redistribution')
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

  it('gives the focus back to the list that got its first source', async () => {
    render('networks')
    const name = 'Add source to IPv6 redistribution'
    // The one below the empty list.
    await userEvent.click((await screen.findAllByRole('button', { name })).at(-1)!)
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Source' }), 'ospfv3')
    await queue()
    expect(screen.getByRole('button', { name })).toHaveFocus()
  })

  it('does not add a source twice', async () => {
    await openForm('networks', 'Add source to IPv4 redistribution')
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

  it('shuts a neighbor down from its row, and asks first unless it is down already', async () => {
    render('neighbors')
    await userEvent.click(await screen.findByRole('button', { name: 'Disable BGP neighbor 192.0.2.10' }))
    const dialog = within(await screen.findByRole('dialog', { name: 'Disable BGP neighbor 192.0.2.10?' }))
    expect(dialog.getByText(/this ends the session, and its routes are gone/i)).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
    await userEvent.click(dialog.getByRole('button', { name: 'Disable' }))
    expect(queuedOps()).toEqual([{ op: 'set', path: path('neighbor', '192.0.2.10', 'shutdown') }])

    // It has "shutdown" already, so enabling needs no question.
    await click('Enable BGP neighbor 192.0.2.2')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('neighbor', '192.0.2.10', 'shutdown') },
      { op: 'delete', path: path('neighbor', '192.0.2.2', 'shutdown') },
    ])
  })

  it('asks before the sessions of a whole group end, but not if the group is down already', async () => {
    const { unmount } = render('peer-groups')
    await userEvent.click(await screen.findByRole('button', { name: 'Disable BGP peer group UPSTREAM' }))
    const dialog = within(await screen.findByRole('dialog', { name: 'Disable BGP peer group UPSTREAM?' }))
    expect(dialog.getByText(/ends the sessions of all neighbors in the group, and their routes are gone/)).toBeInTheDocument()
    await userEvent.click(dialog.getByRole('button', { name: 'Disable' }))
    expect(queuedOps()).toEqual([{ op: 'set', path: path('peer-group', 'UPSTREAM', 'shutdown') }])
    unmount()

    usePendingChangesStore.setState({ changes: [] })
    load({ bgp: { ...BGP, 'peer-group': { UPSTREAM: { 'remote-as': '64514', shutdown: {} } } } })
    render('neighbors')
    await userEvent.click(await screen.findByRole('button', { name: 'Disable BGP neighbor 192.0.2.10' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(queuedOps()).toEqual([{ op: 'set', path: path('neighbor', '192.0.2.10', 'shutdown') }])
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
    await openForm('networks', 'Add source to IPv4 redistribution')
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
    load({ bgp: BGP }, { vrf: { name: { red: {} } } })
    render('networks')
    const form = within(await screen.findByRole('form', { name: 'BGP VRF and VPN settings' }))
    await userEvent.type(await form.findByRole('combobox', { name: 'IPv4 routes from' }), 'red{Enter}')
    await userEvent.click(form.getByRole('button', { name: 'VPNs, IPv4' }))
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
    expect(screen.getAllByText('Enter all three, or none.')).toHaveLength(2)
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

describe('flowspec, which VyOS accepts without applying it', () => {
  it('says so in yellow as soon as the family is used for a neighbor', async () => {
    await openForm('neighbors', 'Edit BGP neighbor 192.0.2.2')
    expect(screen.queryByText(/did not apply them/)).not.toBeInTheDocument()
    await userEvent.selectOptions(choice('Add other routes'), 'IPv4 flowspec')
    expect(screen.getByText(/did not apply them/)).toBeInTheDocument()
  })

  it('says so in the settings while interfaces are set', async () => {
    load({ bgp: BGP })
    const { unmount } = render('settings')
    await userEvent.click(await screen.findByRole('button', { name: 'Flowspec' }))
    expect(screen.queryByText(/did not apply them/)).not.toBeInTheDocument()
    unmount()

    load({ bgp: { ...BGP, 'address-family': { ...BGP['address-family'], 'ipv4-flowspec': { 'local-install': { interface: 'eth1' } } } } })
    render('settings')
    expect(await screen.findByText(/did not apply them/)).toBeInTheDocument()
  })
})

describe('BGP settings that need a step elsewhere or a password', () => {
  it('warns about a listen range whose group has no password', async () => {
    load({
      bgp: {
        ...BGP,
        'peer-group': { OPEN: { 'remote-as': 'external' }, SAFE: { 'remote-as': 'external', password: '••••' } },
        listen: { range: { '192.0.2.0/24': { 'peer-group': 'OPEN' }, '198.51.100.0/24': { 'peer-group': 'SAFE' } } },
      },
    })
    render('settings')
    const alert = await screen.findByText(/Without a password in the group OPEN, every router in these networks/)
    expect(alert).not.toHaveTextContent('SAFE')
  })

  it('names the steps for BMP until a station is committed', async () => {
    load({ bgp: BGP })
    const { unmount } = render('settings')
    await userEvent.click(await screen.findByRole('button', { name: 'Monitoring stations (BMP)' }))
    expect(await screen.findByText(/First load BMP in the/)).toBeInTheDocument()
    unmount()

    load({ bgp: BGP }, { 'system,frr': { bmp: {} } })
    const second = render('settings')
    await userEvent.click(await screen.findByRole('button', { name: 'Monitoring stations (BMP)' }))
    expect(screen.queryByText(/First load BMP in the/)).not.toBeInTheDocument()
    expect(screen.getByText(/restart it before you add a station/)).toBeInTheDocument()
    second.unmount()

    // Once a station is committed, the routing service has started with BMP.
    load({ bgp: { ...BGP, bmp: { target: { a: { address: '192.0.2.9' } } } } }, { 'system,frr': { bmp: {} } })
    render('settings')
    await screen.findByText('Stations')
    expect(screen.queryByText(/restart it before you add a station/)).not.toBeInTheDocument()
  })
})

describe('BGP and VRFs', () => {
  const VRF = { name: { blue: { protocols: { bgp: { 'system-as': '64512' } } } } }
  const root = ['vrf', 'name', 'blue', 'protocols']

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
    expect(screen.queryByText(/has to stay/)).not.toBeInTheDocument()
    act(() => queueChanges([{ op: 'delete', path: path() }], { kind: 'deleted', text: 'BGP' }))
    expect(await screen.findByText(/has to stay as long as a VRF uses BGP, which is not known now/)).toBeInTheDocument()
  })

  it('warns that BGP needs a restart after VRFs used it', async () => {
    load({ bgp: BGP }, { vrf: VRF })
    render('neighbors')
    await screen.findByRole('combobox', { name: 'VRF' })
    await click('Remove BGP')
    expect(within(await screen.findByRole('dialog')).queryByText(/can crash/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    act(() => queueChanges([{ op: 'delete', path: [...root, 'bgp'] }], { kind: 'deleted', text: 'BGP' }))
    await click('Remove BGP')
    expect(await screen.findByText(/restart it before you switch BGP on again/)).toBeInTheDocument()
  })

  it('warns of that too if all VRFs go with the same commit', async () => {
    load({ bgp: BGP }, { vrf: VRF })
    render('neighbors')
    await screen.findByRole('combobox', { name: 'VRF' })
    act(() => queueChanges([{ op: 'delete', path: ['vrf'] }], { kind: 'deleted', text: 'VRFs' }))
    await click('Remove BGP')
    expect(await screen.findByText(/restart it before you switch BGP on again/)).toBeInTheDocument()
  })

  it('names the way to this app if a static route of the router leads into the VRF', async () => {
    const bgp = { 'system-as': '64512' }
    const removal = async (route: object) => {
      load({ bgp: BGP, static: { route } }, { vrf: VRF, [root.join(',')]: { bgp }, service: {} })
      const { unmount } = render('neighbors', 'blue')
      await userEvent.click(await screen.findByRole('button', { name: 'Remove BGP in VRF blue' }))
      const text = (await screen.findByRole('dialog')).textContent
      unmount()
      return text
    }
    expect(await removal({ '10.0.0.0/8': { 'next-hop': { '192.0.2.1': { vrf: 'blue' } } } })).toMatch(/use Safe apply/)
    expect(await removal({ '10.0.0.0/8': { 'next-hop': { '192.0.2.1': {} } } })).not.toMatch(/use Safe apply/)
  })

  it('changes the BGP of a VRF at its own place', async () => {
    load({ bgp: BGP }, { vrf: VRF, [root.join(',')]: { bgp: { 'system-as': '64512', neighbor: { '192.0.2.77': { 'remote-as': '1' } } } } })
    const { unmount } = render('neighbors', 'blue')
    await screen.findByText('192.0.2.77')
    expect(screen.queryByText('192.0.2.2')).not.toBeInTheDocument()
    await click('Delete BGP neighbor 192.0.2.77 in VRF blue')
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getByText('This ends the session, and its routes are gone in VRF blue.')).toBeInTheDocument()
    await userEvent.click(dialog.getByRole('button', { name: 'Delete' }))
    expect(queuedOps()).toEqual([{ op: 'delete', path: [...root, 'bgp', 'neighbor', '192.0.2.77'] }])
    unmount()

    render('settings', 'blue')
    await userEvent.click(await screen.findByRole('button', { name: 'Sessions' }))
    expect(screen.getByRole('checkbox', { name: 'Shut down all sessions' })).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: /Waiting messages/ })).not.toBeInTheDocument()
  })
})

describe('BGP in a VRF', () => {
  const root = ['vrf', 'name', 'blue', 'protocols']
  const vrfs = (blue: object, red: object = {}) => ({ name: { blue: { protocols: blue }, red: { protocols: red } } })
  const loadVrf = (blue: object, red?: object, others = {}) =>
    load({ bgp: BGP }, { vrf: vrfs(blue, red), [root.join(',')]: blue, ...others })
  const family = (...rest: string[]) => [...root, 'bgp', 'address-family', ...rest]

  it('needs its own AS number, and suggests that of the router', async () => {
    loadVrf({})
    render('neighbors', 'blue')
    await userEvent.click(await screen.findByRole('button', { name: 'Switch on BGP in VRF blue' }))
    await waitFor(() => expect(field('System AS')).toHaveAttribute('placeholder', '64512'))
    await fill(field('System AS'), '64600')
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'set', path: [...root, 'bgp', 'system-as'], value: '64600' }])
    expect(usePendingChangesStore.getState().changes[0].summary?.text).toBe('BGP in VRF blue')
  })

  it('offers no routes that VyOS rejects in a VRF', async () => {
    loadVrf({ bgp: { 'system-as': '64512' } })
    render('neighbors', 'blue')
    await userEvent.click((await screen.findAllByRole('button', { name: 'Add neighbor' }))[0])
    const names = within(choice('Add other routes')).getAllByRole('option').map((option) => option.textContent)
    expect(names).toEqual(['None', 'EVPN', 'IPv4 multicast', 'IPv6 multicast'])
  })

  it('takes over routes, and says what is missing on the other side', async () => {
    loadVrf({ bgp: { 'system-as': '64512', 'address-family': { 'ipv4-unicast': { redistribute: { connected: {} } } } } })
    render('networks', 'blue')
    const form = within(await screen.findByRole('form', { name: 'BGP VRF and VPN in VRF blue settings' }))
    await userEvent.type(form.getByRole('combobox', { name: 'IPv4 routes from' }), 'red{Enter}default{Enter}')
    expect(form.getByText(/VRF red has no BGP yet/)).toBeInTheDocument()
    expect(form.getByText(/The router itself doesn't take over IPv4 routes from here/)).toBeInTheDocument()
    await userEvent.click(form.getByRole('button', { name: 'Queue changes' }))
    expect(queuedOps()).toEqual([
      { op: 'set', path: family('ipv4-unicast', 'import', 'vrf'), value: 'red', additive: true },
      { op: 'set', path: family('ipv4-unicast', 'import', 'vrf'), value: 'default', additive: true },
    ])
  })

  it('has to stay as long as others take over its routes', async () => {
    const red = { bgp: { 'system-as': '64512', 'address-family': { 'ipv6-unicast': { import: { vrf: 'blue' } } } } }
    loadVrf({ bgp: { 'system-as': '64512' } }, red)
    queueChanges([{ op: 'delete', path: [...root, 'bgp'] }], { kind: 'deleted', text: 'BGP' })
    render('neighbors', 'blue')
    expect(await screen.findByText(/BGP of VRF blue has to stay .*: VRF red\./)).toBeInTheDocument()
  })

  it('is better removed one commit after the last import from it', async () => {
    const importing = ['vrf', 'name', 'red', 'protocols', 'bgp', 'address-family', 'ipv4-unicast', 'import', 'vrf']
    const red = { bgp: { 'system-as': '64512', 'address-family': { 'ipv4-unicast': { import: { vrf: 'blue' } } } } }
    loadVrf({ bgp: { 'system-as': '64512' } }, red)
    queueChanges(
      [
        { op: 'delete', path: importing, value: 'blue' },
        { op: 'delete', path: [...root, 'bgp'] },
      ],
      { kind: 'deleted', text: 'BGP' },
    )
    render('neighbors', 'blue')
    expect(await screen.findByRole('alert', { name: 'Better use two commits' })).toHaveTextContent('VRF red')
    expect(screen.queryByText(/has to stay/)).not.toBeInTheDocument()
  })

  it('says what a shutdown costs, without the access to this app', async () => {
    loadVrf({ bgp: { 'system-as': '64512', neighbor: { '192.0.2.2': { 'remote-as': '64513' } } } })
    render('neighbors', 'blue')
    await userEvent.click(await screen.findByRole('button', { name: 'Edit BGP neighbor 192.0.2.2 in VRF blue' }))
    await click('Connection')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Shut down' }))
    expect(screen.getByText('This ends the session, and its routes are gone in VRF blue.')).toBeInTheDocument()
  })

  it('keeps the advice about the access if the router takes over its routes', async () => {
    const bgp = { ...BGP, 'address-family': { 'ipv4-unicast': { import: { vrf: 'blue' } } } }
    const blue = { bgp: { 'system-as': '64512', neighbor: { '192.0.2.2': { 'remote-as': '64513' } } } }
    load({ bgp }, { vrf: vrfs(blue), [root.join(',')]: blue })
    render('neighbors', 'blue')
    await userEvent.click(await screen.findByRole('button', { name: 'Delete BGP neighbor 192.0.2.2 in VRF blue' }))
    expect(await screen.findByText(/gone in VRF blue\. If you need them to reach this app, use Safe apply\./)).toBeInTheDocument()
  })

  it('says that VyOS still uses it after the removal', async () => {
    loadVrf({ bgp: { 'system-as': '64512' } })
    render('neighbors', 'blue')
    await userEvent.click(await screen.findByRole('button', { name: 'Remove BGP in VRF blue' }))
    expect(await screen.findByText(/VyOS keeps using what is deleted here until the next commit/)).toBeInTheDocument()
  })

  it('takes over routes only from other VRFs that exist, and says what is lost', async () => {
    loadVrf({ bgp: { 'system-as': '64512', 'address-family': { 'ipv4-unicast': { import: { vrf: 'red' } } } } })
    render('networks', 'blue')
    const form = within(await screen.findByRole('form', { name: 'BGP VRF and VPN in VRF blue settings' }))
    await waitFor(() => expect(form.queryByText(/If you need them/)).not.toBeInTheDocument())
    const sources = form.getByRole('combobox', { name: 'IPv4 routes from' })
    await userEvent.type(sources, 'nope{Enter}')
    expect(form.getByText('nope: There is no VRF nope.')).toBeInTheDocument()
    await userEvent.type(sources, '{Backspace}blue{Enter}')
    expect(form.getByText('blue: This is where the routes go.')).toBeInTheDocument()
    await userEvent.type(sources, '{Backspace}{Backspace}')
    expect(await form.findByText('After the commit, IPv4 routes from VRF red are gone in VRF blue.')).toBeInTheDocument()
  })

  it('says so if the rest of the configuration can not be loaded', async () => {
    const blue = { bgp: { 'system-as': '64512' } }
    server.use(
      http.get('/api/config/tree', ({ request }) => {
        const path = new URL(request.url).searchParams.get('path')
        if (path === 'protocols') return HttpResponse.json({ error: 'unreachable' }, { status: 502 })
        return HttpResponse.json({ data: path === 'vrf' ? vrfs(blue) : path === root.join(',') ? blue : {} })
      }),
    )
    render('networks', 'blue')
    expect(await screen.findByText(/not known what EVPN still needs/)).toBeInTheDocument()
    expect(screen.getByText(/BGP of the other VRFs, so nothing is checked/)).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /Announce all VXLAN networks/ })).not.toBeInTheDocument()
  })

  it('says so if the use of its routes is not known', async () => {
    const blue = { bgp: { 'system-as': '64512' } }
    server.use(
      http.get('/api/config/tree', ({ request }) => {
        const path = new URL(request.url).searchParams.get('path')
        if (path === 'protocols') return HttpResponse.json({ error: 'unreachable' }, { status: 502 })
        return HttpResponse.json({ data: path === 'vrf' ? vrfs(blue) : path === root.join(',') ? blue : {} })
      }),
    )
    queueChanges([{ op: 'delete', path: [...root, 'bgp'] }], { kind: 'deleted', text: 'BGP' })
    render('neighbors', 'blue')
    expect(await screen.findByText(/has to stay as long as others take over its routes/)).toBeInTheDocument()
  })

  it('shows the live state of its own neighbors', async () => {
    loadVrf({ bgp: { 'system-as': '64512', neighbor: { '192.0.2.2': { 'remote-as': '64513' } } } })
    showStates(
      live('192.0.2.2', { state: 'Active' }),
      live('192.0.2.2', { vrf: 'blue', state: 'Established', upFor: '00:01:38' }),
      live('192.0.2.9', { vrf: 'red', state: 'Active' }),
    )
    render('neighbors', 'blue')
    await waitFor(() => expect(states()).toEqual([['192.0.2.2', 'Established for 00:01:38', '']]))
    expect(screen.queryByRole('region', { name: 'Other live neighbors' })).not.toBeInTheDocument()
  })

  it('announces its routes with EVPN only through a VXLAN of its own', async () => {
    loadVrf({ bgp: { 'system-as': '64512' } })
    render('networks', 'blue')
    const form = within(await screen.findByRole('form', { name: 'BGP EVPN in VRF blue settings' }))
    await userEvent.click(form.getByRole('button', { name: 'Routes of this VRF' }))
    await userEvent.click(form.getByRole('checkbox', { name: 'Announce the IPv4 routes of BGP' }))
    expect(await form.findByText(/VRF blue needs a number \(VNI\)/)).toBeInTheDocument()
    await waitFor(() => expect(form.queryByRole('checkbox', { name: /Announce all VXLAN networks/ })).not.toBeInTheDocument())
    await userEvent.click(form.getByRole('button', { name: 'Queue changes' }))
    expect(queuedOps()).toEqual([{ op: 'set', path: family('l2vpn-evpn', 'advertise', 'ipv4', 'unicast') }])
  })
})

describe('rare address families', () => {
  const neighbor = path('neighbor', '192.0.2.2', 'address-family')

  it('stay out of sight until one is added', async () => {
    await openForm('neighbors', 'Edit BGP neighbor 192.0.2.2')
    expect(screen.queryByRole('group', { name: 'EVPN routes' })).not.toBeInTheDocument()
    await userEvent.selectOptions(choice('Add other routes'), 'EVPN')
    const evpn = within(screen.getByRole('group', { name: 'EVPN routes' }))
    expect(evpn.getByRole('checkbox', { name: 'Exchange EVPN routes' })).toBeChecked()
    expect(evpn.queryByRole('combobox', { name: 'Prefix list for receiving' })).not.toBeInTheDocument()
    expect(evpn.queryByRole('button', { name: /^Default route/ })).not.toBeInTheDocument()
    await fill(evpn.getByRole('combobox', { name: 'Route map for receiving' }), 'IN')
    await queue()
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...neighbor, 'l2vpn-evpn'] },
      { op: 'set', path: [...neighbor, 'l2vpn-evpn', 'route-map', 'import'], value: 'IN' },
    ])
    expect(cells('Neighbors')[0][3]).toBe('IPv4, EVPN')
  })

  it('come from the peer group too, which has fewer of them', async () => {
    load({ bgp: { ...BGP, 'peer-group': { UPSTREAM: { 'remote-as': '64514', 'address-family': { 'ipv4-vpn': {} } } } } })
    const { unmount } = render('neighbors')
    await userEvent.click(await screen.findByRole('button', { name: 'Edit BGP neighbor 192.0.2.10' }))
    expect(screen.getByRole('checkbox', { name: 'Own settings for IPv4 VPN routes' })).toBeInTheDocument()
    unmount()
    await openForm('peer-groups', 'Edit BGP peer group UPSTREAM')
    expect(within(choice('Add other routes')).queryByRole('option', { name: /flowspec|multicast/ })).not.toBeInTheDocument()
  })

  it('follow the rules for neighbors in the own AS and in others', async () => {
    const reflecting = { 'address-family': { 'ipv4-vpn': { 'route-reflector-client': {} } } }
    load({ bgp: { ...BGP, 'peer-group': { ...BGP['peer-group'], PE: reflecting } } })
    await openForm('neighbors', 'Edit BGP neighbor 192.0.2.2')
    await userEvent.selectOptions(choice('Peer group'), 'PE')
    expect(screen.getByText(/^PE makes its neighbors route reflector clients/)).toBeInTheDocument()
    await fill(choice('Remote AS'), '64512')
    expect(screen.queryByText(/^PE makes its neighbors/)).not.toBeInTheDocument()

    await userEvent.selectOptions(choice('Add other routes'), 'IPv4 multicast')
    await click('Next hop and AS path, IPv4 multicast')
    const multicast = within(screen.getByRole('group', { name: 'IPv4 multicast routes' }))
    await userEvent.click(multicast.getByRole('checkbox', { name: 'Remove private AS numbers' }))
    expect(multicast.getByText('Not possible for a neighbor in your own AS.')).toBeInTheDocument()
  })

  it('do not allow the same routes with and without labels', async () => {
    await openForm('neighbors', 'Edit BGP neighbor 192.0.2.2')
    await userEvent.selectOptions(choice('Add other routes'), 'IPv4 labeled')
    expect(screen.getByText(/same routes without labels/)).toBeInTheDocument()
    await queue()
    expect(queuedOps()).toEqual([])
    await userEvent.click(screen.getByRole('checkbox', { name: 'Exchange IPv4 routes' }))
    await queue()
    expect(queuedOps()).toEqual([
      { op: 'delete', path: [...neighbor, 'ipv4-unicast'] },
      { op: 'set', path: [...neighbor, 'ipv4-labeled-unicast'] },
    ])
  })

  it('do not allow them together with those of the group or its neighbors', async () => {
    const labeled = { 'ipv4-labeled-unicast': {} }
    const peers = {
      neighbor: { ...BGP.neighbor, '192.0.2.10': { 'peer-group': 'UPSTREAM', 'address-family': { 'ipv4-unicast': {} } } },
      'peer-group': { UPSTREAM: { 'remote-as': '64514' }, PE: { 'address-family': labeled } },
    }
    load({ bgp: { ...BGP, ...peers } })
    const { unmount } = render('neighbors')
    await userEvent.click(await screen.findByRole('button', { name: 'Edit BGP neighbor 192.0.2.2' }))
    await userEvent.selectOptions(choice('Peer group'), 'PE')
    expect(screen.getByText('Not possible, because PE has the same routes with labels.')).toBeInTheDocument()
    unmount()

    await openForm('peer-groups', 'Edit BGP peer group UPSTREAM')
    await userEvent.selectOptions(choice('Add other routes'), 'IPv4 labeled')
    expect(screen.getByText(/as these neighbors have the same routes without labels: 192\.0\.2\.10\./)).toBeInTheDocument()
    await queue()
    expect(queuedOps()).toEqual([])
  })

  it('do not accept a missing route map where VyOS rejects it', async () => {
    await openForm('neighbors', 'Edit BGP neighbor 192.0.2.2')
    for (const [name, group, isRejected] of [
      ['EVPN', 'EVPN routes', true],
      ['IPv4 VPN', 'IPv4 VPN routes', false],
    ] as const) {
      await userEvent.selectOptions(choice('Add other routes'), name)
      const map = within(screen.getByRole('group', { name: group })).getByRole('combobox', { name: 'Route map for receiving' })
      await fill(map, 'NOPE')
      if (isRejected) expect(map).toBeInvalid()
      else expect(map).not.toBeInvalid()
    }
  })

  it('exchange nothing without a filter if the settings require one', async () => {
    const evpn = { '192.0.2.2': { 'remote-as': '64513', 'address-family': { 'l2vpn-evpn': {} } } }
    load({ bgp: { ...BGP, neighbor: evpn, parameters: { 'ebgp-requires-policy': {} } } })
    await openForm('neighbors', 'Edit BGP neighbor 192.0.2.2')
    expect(screen.getByRole('alert', { name: 'Without a filter' })).toHaveTextContent(/EVPN: nothing is announced/)
    expect(screen.getByText('No filter')).toBeInTheDocument()
  })

  const VPN = { 'ipv4-vpn': { network: { '198.51.100.0/24': { rd: '64512:1', label: '100' } } } }

  it.each([
    ['2025.11', VPN, true],
    ['2026.03', VPN, true],
    ['2026.03', BGP['address-family'], false],
    ['2026.11', VPN, false],
    ['2026.12.24-0014-rolling', VPN, false],
  ])('say on %s whether a network for VPNs can block commits', async (version, families, blocks) => {
    server.use(http.get('/api/system/info', () => HttpResponse.json({ hostname: 'router', version })))
    load({ bgp: { ...BGP, 'address-family': families } })
    const { queryClient } = render('networks')
    await screen.findByText('198.51.100.0/24')
    await waitFor(() => expect(queryClient.isFetching()).toBe(0))
    expect(screen.queryAllByText(/until you add the network again as it was/)).toHaveLength(blocks ? 1 : 0)
  })

  it('advise a restart if BGP with a network for VPNs goes', async () => {
    load({ bgp: { ...BGP, 'address-family': VPN } })
    render('networks')
    await userEvent.click(await screen.findByRole('button', { name: 'Remove BGP' }))
    expect(await screen.findByText(/restart it before you switch BGP on again/)).toBeInTheDocument()
  })

  it('have networks of their own, with a label for VPNs', async () => {
    await openForm('networks', 'Add network')
    await userEvent.type(choice('Prefixes'), '198.51.100.0/24{Enter}')
    expect(screen.getByText(/already exists/)).toBeInTheDocument()
    await click('Another address family')
    await userEvent.selectOptions(choice('Kind of routes'), 'VPN')
    expect(screen.queryByText(/already exists/)).not.toBeInTheDocument()
    await queue()
    expect(screen.getByText('Enter a label.')).toBeInTheDocument()
    const drawer = within(screen.getByRole('dialog'))
    await fill(drawer.getByRole('textbox', { name: 'Route distinguisher' }), '64512:1')
    await fill(drawer.getByRole('textbox', { name: 'MPLS label' }), '100')
    await queue()
    const network = path('address-family', 'ipv4-vpn', 'network', '198.51.100.0/24')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...network, 'rd'], value: '64512:1' },
      { op: 'set', path: [...network, 'label'], value: '100' },
    ])
    expect(cells('Networks')).toEqual([
      ['198.51.100.0/24', 'normal', '', ''],
      ['198.51.100.0/24New', 'VPN', '', 'route distinguisher 64512:1, label 100'],
    ])
  })

  it('say in the open what the labeled and multicast kinds do not do', async () => {
    await openForm('networks', 'Add network')
    await click('Another address family')
    await userEvent.selectOptions(choice('Kind of routes'), 'multicast')
    expect(screen.getByText('In our tests, VyOS accepted these networks, but did not announce them.')).toBeInTheDocument()
    await userEvent.selectOptions(choice('Kind of routes'), 'labeled-unicast')
    expect(screen.getByText(/VyOS forgets the labeled ones when a session restarts/)).toBeInTheDocument()
    expect(screen.queryByText(/did not announce/)).not.toBeInTheDocument()
    await userEvent.selectOptions(choice('Kind of routes'), '')
    expect(screen.queryByText(/VyOS forgets/)).not.toBeInTheDocument()
  })

  it('have summaries, but not multicast ones for IPv6', async () => {
    await openForm('networks', 'Add summary')
    await fill(field('Prefix'), '2001:db8::/32')
    await click('Another address family')
    await userEvent.selectOptions(choice('Kind of routes'), 'multicast')
    expect(screen.getByText(/only sum up multicast routes for IPv4/)).toBeInTheDocument()
    await fill(field('Prefix'), '198.51.0.0/16')
    await queue()
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('address-family', 'ipv4-multicast', 'aggregate-address', '198.51.0.0/16') },
    ])
    await click('Delete BGP summary 198.51.0.0/16 (multicast)')
    expect(queuedOps()).toEqual([])
  })

  it('announce VXLAN networks, and only then have settings for each', async () => {
    render('networks')
    const form = within(await screen.findByRole('form', { name: 'BGP EVPN settings' }))
    await userEvent.click(form.getByRole('button', { name: 'Single networks' }))
    await userEvent.click(form.getByRole('button', { name: 'Add network' }))
    await fill(form.getByRole('textbox', { name: 'Network number (VNI)' }), '100')
    await fill(form.getByRole('textbox', { name: 'Route distinguisher' }), '64512:100')
    expect(form.getByText(/Only possible if all VXLAN networks/)).toBeInTheDocument()
    await userEvent.click(form.getByRole('checkbox', { name: /Announce all VXLAN networks/ }))
    expect(form.queryByText(/Only possible if all VXLAN networks/)).not.toBeInTheDocument()
    expect(await form.findByText(/There is no VXLAN interface yet/)).toBeInTheDocument()
    expect(form.queryByText(/no longer get networks from here/)).not.toBeInTheDocument()
    await userEvent.click(form.getByRole('button', { name: 'Queue changes' }))
    const evpn = path('address-family', 'l2vpn-evpn')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...evpn, 'advertise-all-vni'] },
      { op: 'set', path: [...evpn, 'vni', '100', 'rd'], value: '64512:100' },
    ])
  })

  it('say what others lose without EVPN', async () => {
    load({ bgp: { ...BGP, 'address-family': { 'l2vpn-evpn': { 'advertise-all-vni': {} } } } })
    render('networks')
    const form = within(await screen.findByRole('form', { name: 'BGP EVPN settings' }))
    await userEvent.click(form.getByRole('checkbox', { name: /Announce all VXLAN networks/ }))
    expect(form.getByText(/no longer get networks from here with EVPN/)).toBeInTheDocument()
  })

  it('knows which interfaces MPLS can use', async () => {
    load({ bgp: BGP }, { interfaces: { ethernet: { eth1: {}, eth2: { vrf: 'red' } } } })
    render('settings')
    await userEvent.click(await screen.findByRole('button', { name: 'MPLS' }))
    await click('Add interface')
    await fill(field('Interface'), 'eth2')
    expect(await screen.findByText('eth2 belongs to VRF red.')).toBeInTheDocument()
    await fill(field('Interface'), 'eth1')
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'set', path: path('interface', 'eth1', 'mpls', 'forwarding') }])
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
        'IPv4: 948,213 received, 2 sent; IPv6: 0 received; EVPN: 1 received, 0 sent',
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

describe('BGP on a router that lacks options', () => {
  const family = (node: string, ...options: string[]) => options.map((option) => `address-family ${node} ${option}`)
  const has = (...paths: string[]) => routerHas(paths.map((path) => `protocols bgp ${path}`))

  it('has only the settings that exist', async () => {
    has(
      ...['system-as', 'parameters router-id', 'timers keepalive', 'parameters shutdown', 'interface * mpls forwarding'],
      ...['address', 'port', 'monitor ipv4-unicast pre-policy'].map((option) => `bmp target * ${option}`),
    )
    load({ bgp: { ...BGP, interface: { eth1: { mpls: { forwarding: {} } } }, bmp: { target: { a: { address: '192.0.2.9' } } } } })
    render('settings')
    expect(await screen.findByRole('checkbox', { name: 'Forward packets with labels' })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'Pass on VPN routes to the other AS' })).not.toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'IPv4 routes before the filters' })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'IPv4 chosen routes' })).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Source interface' })).not.toBeInTheDocument()
    await click('Timers')
    expect(field('Keepalive interval (seconds)')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: /After a start/ })).not.toBeInTheDocument()
    await click('Sessions')
    expect(screen.getByRole('checkbox', { name: 'Shut down all sessions' })).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: /Waiting messages/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Route reflector' })).not.toBeInTheDocument()
  })

  it('looks for the options of a neighbor in each address family', async () => {
    const unicast = ['route-map import', 'weight']
    has(
      ...['remote-as', 'bfd profile', 'address-family l2vpn-evpn'].map((option) => `neighbor * ${option}`),
      ...[...family('ipv4-unicast', ...unicast), ...family('ipv6-unicast', 'route-map import')].map((path) => `neighbor * ${path}`),
    )
    load({ bgp: BGP })
    render('neighbors')
    await userEvent.click(await screen.findByRole('button', { name: 'Edit BGP neighbor 192.0.2.2' }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'Exchange IPv6 routes' }))
    expect(screen.getAllByRole('combobox', { name: 'Route map for receiving' })).toHaveLength(2)
    expect(screen.queryByRole('combobox', { name: 'Route map for announcing' })).not.toBeInTheDocument()
    expect(screen.getByText('Limits and preference, IPv4')).toBeInTheDocument()
    expect(screen.queryByText('Limits and preference, IPv6')).not.toBeInTheDocument()
    const others = within(choice('Add other routes')).getAllByRole('option')
    expect(others.map((option) => option.textContent)).toEqual(['None', 'EVPN'])
    await click('Timers, BFD and restart')
    await userEvent.click(screen.getByRole('checkbox', { name: 'BFD' }))
    expect(choice('BFD profile')).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /Only start the session/ })).not.toBeInTheDocument()
  })

  it('looks for the options of a VRF there, and offers no tables that can not be redistributed', async () => {
    const inVrf = 'vrf name * protocols bgp'
    routerHas([
      ...family('ipv4-unicast', 'import vrf', 'route-map vrf import', 'redistribute static', 'redistribute table *'),
      ...family('ipv6-unicast', 'import vrf', 'redistribute static'),
    ].map((path) => `${inVrf} ${path}`))
    load({}, { vrf: { name: { red: {}, blue: {} } }, 'vrf,name,red,protocols': { bgp: { 'system-as': '64512' } } })
    render('networks', 'red')
    expect(await screen.findByRole('combobox', { name: 'Route map for IPv4' })).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Route map for IPv6' })).not.toBeInTheDocument()
    expect(choice('IPv6 routes from')).toBeInTheDocument()
    await click('Add source to IPv6 redistribution')
    expect(screen.queryByRole('option', { name: 'another routing table' })).not.toBeInTheDocument()
    await click('Cancel')
    await click('Add source to IPv4 redistribution')
    expect(screen.getByRole('option', { name: 'another routing table' })).toBeInTheDocument()
  })
})
