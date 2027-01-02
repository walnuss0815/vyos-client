import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { child } from '../../lib/configTree'
import { queueChanges, usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders, routerHas } from '../../test/testUtils'
import BgpNetworksPage from './BgpNetworksPage'
import { BgpPages } from './BgpLayout'
import IsisPage from './IsisPage'
import MplsPage from './MplsPage'
import SegmentRoutingPage from './SegmentRoutingPage'
import TrafficEngineeringPage from './TrafficEngineeringPage'

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
// An empty list has its add button twice.
const click = async (name: string | RegExp) => userEvent.click((await screen.findAllByRole('button', { name }))[0])
const queueDrawer = () =>
  userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Queue changes' }))
const text = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const rowsOf = async (name: string) =>
  within(await screen.findByRole('region', { name }))
    .getAllByRole('row')
    .slice(1)
    .map((row) => row.textContent)

function load(protocols: object, rest: Record<string, unknown> = {}) {
  const data: Record<string, unknown> = {
    interfaces: { ethernet: { eth0: {}, eth1: {}, eth2: {} } },
    policy: {},
    ...rest,
    protocols,
  }
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      const path = new URL(request.url).searchParams.get('path')
      return HttpResponse.json({ data: (path ? path.split(',').reduce<unknown>(child, data) : data) ?? null })
    }),
  )
}

const onVersion = (version: string) =>
  server.use(http.get('/api/system/info', () => HttpResponse.json({ hostname: 'router', version })))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
})

describe('MPLS', () => {
  const mpls = (...path: string[]) => ['protocols', 'mpls', ...path]
  const ldp = (...path: string[]) => mpls('ldp', ...path)
  const LDP = {
    'router-id': '10.255.0.1',
    discovery: { 'transport-ipv4-address': '10.255.0.1' },
    interface: { eth1: {} },
  }

  it('switches LDP on with all that it needs', async () => {
    load({ static: {} })
    renderWithProviders(<MplsPage />)
    await click('Switch on LDP')
    const form = within(screen.getByRole('form', { name: 'LDP settings' }))
    await userEvent.click(form.getByRole('button', { name: 'Queue changes' }))
    expect(form.getByRole('textbox', { name: 'Router ID' })).toHaveAccessibleDescription('Enter a router ID.')
    expect(form.getByRole('combobox', { name: 'Transport address' })).toHaveAccessibleDescription('Enter an address.')
    expect(form.getByText('Add at least one interface.')).toBeInTheDocument()
    await fill(form.getByRole('textbox', { name: 'Router ID' }), '10.255.0.1')
    await fill(form.getByRole('combobox', { name: 'Transport address' }), '10.255.0.1')
    await userEvent.type(form.getByRole('combobox', { name: 'Interfaces' }), 'eth1{Enter}')
    await userEvent.click(form.getByRole('button', { name: 'Queue changes' }))
    expect(queuedOps()).toEqual([
      { op: 'set', path: ldp('router-id'), value: '10.255.0.1' },
      { op: 'set', path: ldp('discovery', 'transport-ipv4-address'), value: '10.255.0.1' },
      { op: 'set', path: ldp('interface', 'eth1') },
      { op: 'set', path: mpls('interface'), value: 'eth1', additive: true },
    ])
    expect(await screen.findByText(/neither runs here/)).toBeInTheDocument()
    expect(screen.queryByText(/will reject the next commit/)).not.toBeInTheDocument()
  })

  it('shows the neighbors, and counts labels only on request', async () => {
    load({ ospf: {}, mpls: { interface: 'eth1', ldp: LDP } })
    let counted = 0
    server.use(
      http.get('/api/protocols/ldp/neighbors', () =>
        HttpResponse.json({
          neighbors: [
            { routerId: '10.255.0.2', family: 'ipv4', state: 'connected', uptime: '00:00:44', sources: ['eth1'] },
            { routerId: '10.255.0.3', family: 'ipv4', state: 'heard', sources: ['eth2'] },
          ],
        }),
      ),
      http.get('/api/protocols/ldp/labels', () => {
        counted++
        return HttpResponse.json({ count: 12 })
      }),
    )
    renderWithProviders(<MplsPage />)
    await screen.findByText('10.255.0.3')
    expect((await rowsOf('Live status')).map((row) => row?.trim())).toEqual([
      '10.255.0.2Connected eth1IPv400:00:44',
      '10.255.0.3Not connected but it can be heardeth2',
    ])
    expect(counted).toBe(0)
    await click('Count the labels in use')
    expect(await screen.findByText('12 labels from LDP in use')).toBeInTheDocument()
    expect(screen.queryByText(/neither runs here/)).not.toBeInTheDocument()
  })

  it('says where packets with labels are dropped, and fixes it', async () => {
    load({ ospf: {}, mpls: { ldp: LDP } })
    renderWithProviders(<MplsPage />)
    expect(await screen.findByText(/MPLS is off for eth1/)).toBeInTheDocument()
    await click('Switch on MPLS there')
    expect(queuedOps()).toEqual([{ op: 'set', path: mpls('interface'), value: 'eth1', additive: true }])
    expect(screen.queryByText(/MPLS is off for/)).not.toBeInTheDocument()
    expect(screen.getByText(/LDP has been running without MPLS/)).toBeInTheDocument()
    await click('Delete LDP interface eth1')
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getByText(/neighbors that are only reached over eth1 end/)).toBeInTheDocument()
    await userEvent.click(dialog.getByRole('button', { name: /^Delete/ }))
    expect(await screen.findByText(/LDP needs at least one interface/)).toBeInTheDocument()
  })

  it('warns before sessions end', async () => {
    load({ ospf: {}, mpls: { interface: ['eth1', 'eth2'], ldp: { ...LDP, neighbor: { '10.255.0.2': { 'session-holdtime': '60' }, '10.255.0.3': {} } } } })
    renderWithProviders(<MplsPage />)
    await screen.findByRole('form', { name: 'LDP settings' })
    expect(screen.queryByText(/The commit ends/)).not.toBeInTheDocument()
    await fill(choice('Transport address, IPv4'), '10.255.0.9')
    expect(screen.getByText(/ends the LDP sessions over IPv4\./)).toBeInTheDocument()
    await fill(text('Router ID'), '10.255.0.9')
    expect(screen.getByText(/ends all LDP sessions\./)).toBeInTheDocument()

    await click('Edit LDP neighbor 10.255.0.2')
    expect(screen.queryByText(/ends a session with this neighbor/)).not.toBeInTheDocument()
    await fill(text('Lost after (seconds)'), '90')
    expect(screen.getByText(/ends a session with this neighbor/)).toBeInTheDocument()
    await queueDrawer()
    await click('Delete LDP neighbor 10.255.0.2')
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getByText('This ends the session with it.')).toBeInTheDocument()
    await userEvent.click(dialog.getByRole('button', { name: 'Cancel' }))
    await click('Delete LDP neighbor 10.255.0.3')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('says what else needs MPLS on an interface', async () => {
    load({ mpls: { interface: ['eth1', 'eth2'] } })
    renderWithProviders(<MplsPage />)
    await screen.findByText('eth2')
    expect(screen.queryByText(/drops packets with labels/)).not.toBeInTheDocument()
    await click('Remove eth2')
    expect(screen.getByText(/drops packets with labels on eth2\..*segment routing of OSPF and IS-IS, and VPNs/)).toBeInTheDocument()
  })

  it('offers LDP no interfaces of VRFs', async () => {
    load(
      { mpls: { interface: ['eth1', 'eth2'] } },
      { interfaces: { ethernet: { eth1: {}, eth2: { vrf: 'red' }, eth3: {}, eth4: { vrf: 'red' } } } },
    )
    renderWithProviders(<MplsPage />)
    await click('Switch on LDP')
    const form = within(screen.getByRole('form', { name: 'LDP settings' }))
    expect(await form.findByRole('button', { name: 'Remove eth1' })).toBeInTheDocument()
    expect(form.queryByRole('button', { name: 'Remove eth2' })).not.toBeInTheDocument()
    await userEvent.click(form.getByRole('combobox', { name: 'Interfaces' }))
    expect(await screen.findByRole('option', { name: 'eth3' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'eth4' })).not.toBeInTheDocument()
  })

  it('never shows the password of a neighbor', async () => {
    load({ ospf: {}, mpls: { interface: 'eth1', ldp: { ...LDP, neighbor: { '10.255.0.2': { password: '••••••••' } } } } })
    renderWithProviders(<MplsPage />)
    await click('Edit LDP neighbor 10.255.0.2')
    const password = screen.getByLabelText(/^Password/)
    expect(password).toHaveValue('')
    expect(password).toHaveAttribute('type', 'password')
    expect(password).toHaveAttribute('placeholder', 'Set, leave blank to keep')
    await fill(password, 'hunter2')
    await queueDrawer()
    expect(queuedOps()).toEqual([{ op: 'set', path: ldp('neighbor', '10.255.0.2', 'password'), value: 'hunter2' }])
    expect(document.body).not.toHaveTextContent('hunter2')
    expect(sessionStorage.getItem('vyos-client-pending-changes')).not.toContain('hunter2')
  })

  it('filters labels, and says when a filter does nothing', async () => {
    load({ ospf: {}, mpls: { interface: 'eth1', ldp: LDP } }, { policy: { 'access-list': { '10': {} } } })
    renderWithProviders(<MplsPage />)
    await click('Filters for IPv4')
    await fill(choice('Accept them from'), '10')
    expect(screen.getByText(/ignores the list of neighbors for accepted labels/)).toBeInTheDocument()
    await fill(choice('Accept labels for'), '99')
    expect(choice('Accept labels for')).toHaveAccessibleDescription(/no IPv4 access list 99.*nothing matches/)
    expect(screen.queryByText(/ignores the list of neighbors/)).not.toBeInTheDocument()
    await userEvent.click(
      within(screen.getByRole('form', { name: 'LDP settings' })).getByRole('button', { name: 'Queue changes' }),
    )
    const filter = ldp('import', 'ipv4', 'import-filter')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...filter, 'filter-access-list'], value: '99' },
      { op: 'set', path: [...filter, 'neighbor-access-list'], value: '10' },
    ])
  })
})

describe('Segment routing', () => {
  const sr = (...path: string[]) => ['protocols', 'segment-routing', ...path]
  const SR = { interface: { eth1: { srv6: {} } }, srv6: { locator: { MAIN: { prefix: '2001:db8:a::/64' } } } }

  it('adds a locator with sizes that fit', async () => {
    load({})
    renderWithProviders(<SegmentRoutingPage />)
    await click('Add locator')
    await fill(text('Name'), 'MAIN')
    await fill(text('Prefix'), '2001:db8:a::/48')
    expect(screen.getByRole('alert')).toHaveTextContent('64 bits together, but the prefix has 48')
    await click('Use 32 and 16')
    expect(screen.queryByText(/bits together/)).not.toBeInTheDocument()
    await queueDrawer()
    const locator = sr('srv6', 'locator', 'MAIN')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...locator, 'prefix'], value: '2001:db8:a::/48' },
      { op: 'set', path: [...locator, 'block-len'], value: '32' },
      { op: 'set', path: [...locator, 'node-len'], value: '16' },
    ])
    expect(await screen.findByText(/SRv6 needs at least one interface/)).toBeInTheDocument()
  })

  it('leaves nothing in the queue after a new locator is dropped', async () => {
    load({ 'segment-routing': { interface: { eth1: { srv6: {} } } } })
    renderWithProviders(<SegmentRoutingPage />)
    await click('Add locator')
    await fill(text('Name'), 'MAIN')
    await fill(text('Prefix'), '2001:db8:a::/64')
    await queueDrawer()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete SRv6 locator MAIN' })).toBeEnabled())
    await click('Delete SRv6 locator MAIN')
    expect(queuedOps()).toEqual([])
  })

  it('warns before a required signature outlives its interface', async () => {
    const srv6 = (hmac?: string) => ({ srv6: hmac ? { hmac } : {} })
    load({ 'segment-routing': { interface: { eth0: srv6('ignore'), eth1: srv6('drop'), eth2: srv6('drop') } } })
    renderWithProviders(<SegmentRoutingPage />)
    await click('Delete SRv6 interface eth0')
    expect(queuedOps()).toHaveLength(1)
    await click('Delete SRv6 interface eth1')
    expect(await screen.findByText(/keeps dropping packets with segments on eth1.*First set.*“Not checked” and commit/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    // Another value in the same commit doesn't help.
    await click('Edit SRv6 interface eth2')
    await userEvent.selectOptions(choice('Signature (HMAC)'), 'ignore')
    await queueDrawer()
    await click('Delete SRv6 interface eth2')
    expect(await screen.findByText(/keeps dropping packets with segments on eth2/)).toBeInTheDocument()
  })

  it('says how to keep out segments from others, as soon as there is a locator', async () => {
    load({ 'segment-routing': { interface: { eth1: {} } } })
    const { unmount } = renderWithProviders(<SegmentRoutingPage />)
    await screen.findByText('eth1')
    expect(screen.queryByText('Keep out segments from others')).not.toBeInTheDocument()
    unmount()
    load({ 'segment-routing': SR })
    renderWithProviders(<SegmentRoutingPage />)
    expect(await screen.findByText('Keep out segments from others')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Prerouting' })).toHaveAttribute('href', '/firewall/rulesets/ipv6/raw/prerouting')

    const path = ['firewall', 'ipv6', 'prerouting', 'raw', 'rule', '10']
    act(() =>
      queueChanges(
        [
          { op: 'set', path: [...path, 'action'], value: 'drop' },
          { op: 'set', path: [...path, 'destination', 'address'], value: '2001:db8:a::/64' },
        ],
        { kind: 'new', text: 'rule' },
      ),
    )
    expect(screen.queryByText('Keep out segments from others')).not.toBeInTheDocument()
  })

  it('says that VyOS has no keys for signatures', async () => {
    load({})
    renderWithProviders(<SegmentRoutingPage />)
    await click('Add interface')
    expect(screen.queryByText(/drops all packets with segments/)).not.toBeInTheDocument()
    await userEvent.selectOptions(choice('Signature (HMAC)'), 'drop')
    expect(choice('Signature (HMAC)')).toHaveAccessibleDescription(/Without keys, this drops all packets with segments/)
  })

  it('deletes the empty node with the last locator, and warns if it is used', async () => {
    load({ 'segment-routing': SR, bgp: { srv6: { locator: 'MAIN' } } })
    server.use(
      http.get('/api/protocols/srv6/locators', () =>
        HttpResponse.json({ locators: [{ name: 'MAIN', prefix: '2001:db8:a::/64', up: true }] }),
      ),
    )
    renderWithProviders(<SegmentRoutingPage />)
    await screen.findByText('Up')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete SRv6 locator MAIN' })).toBeEnabled())
    await click('Delete SRv6 locator MAIN')
    expect(await screen.findByText(/Still used by BGP/)).toBeInTheDocument()
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Delete/ }))
    expect(queuedOps()).toEqual([
      { op: 'delete', path: sr('srv6', 'locator', 'MAIN') },
      { op: 'delete', path: sr('srv6') },
    ])
  })

  it.each([
    ['2025.11', true],
    ['2026.02', false],
    ['2026.12.24-0014-rolling', false],
  ])('says for %s whether a locator blocks later commits', async (version, blocks) => {
    load({ 'segment-routing': SR })
    onVersion(version)
    renderWithProviders(<SegmentRoutingPage />)
    await screen.findByText('MAIN')
    if (blocks) expect(await screen.findByText(/rejects every later commit/)).toBeInTheDocument()
    else expect(screen.queryByText(/rejects every later commit/)).not.toBeInTheDocument()
  })

  it('adds a segment list', async () => {
    load({})
    renderWithProviders(<SegmentRoutingPage />)
    await click('Add segment list')
    await fill(text('Name'), 'WAY')
    await queueDrawer()
    expect(screen.getByText('Add at least one segment.')).toBeInTheDocument()
    await click('Add segment')
    await fill(text('Label'), '16010')
    await click('Add segment')
    const second = within(screen.getByRole('group', { name: 'segment 2' }))
    await userEvent.selectOptions(second.getByRole('combobox', { name: 'Leads to' }), 'prefix')
    await fill(second.getByRole('textbox', { name: 'Its prefix' }), '10.255.0.2/32')
    await queueDrawer()
    const index = sr('traffic-engineering', 'segment-list', 'WAY', 'index')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...index, '10', 'mpls', 'label'], value: '16010' },
      { op: 'set', path: [...index, '20'] },
      { op: 'set', path: [...index, '20', 'nai', 'prefix', 'ipv4', 'prefix-identifier', '10.255.0.2/32', 'algorithm', 'spf'] },
    ])
  })
})

describe('Traffic engineering', () => {
  const te = (...path: string[]) => ['protocols', 'traffic-engineering', ...path]

  it('describes a link, and says that nobody announces it', async () => {
    load({ 'traffic-engineering': { 'admin-group': { SLOW: { 'bit-position': '0' } } } })
    renderWithProviders(<TrafficEngineeringPage />)
    await click('Add admin group')
    expect(text('Bit')).toHaveValue('1')
    await fill(text('Bit'), '0')
    expect(text('Bit')).toHaveAccessibleDescription('SLOW has it already.')
    await fill(text('Bit'), '4')
    await fill(text('Name'), 'FAST')
    await queueDrawer()
    await click('Add interface')
    await fill(choice('Interface'), 'eth1')
    await fill(text('Bandwidth (Mbit/s)'), '1000')
    await userEvent.type(choice('Admin groups'), 'FAST{Enter}')
    await queueDrawer()
    expect(queuedOps()).toEqual([
      { op: 'set', path: te('admin-group', 'FAST', 'bit-position'), value: '4' },
      { op: 'set', path: te('interface', 'eth1', 'max-bandwidth'), value: '1000' },
      { op: 'set', path: te('interface', 'eth1', 'admin-group'), value: 'FAST', additive: true },
    ])
    expect(await screen.findByText(/Nobody hears about these links yet/)).toBeInTheDocument()
    await click('Delete admin group FAST')
    expect(await screen.findByText(/eth1 is in the admin group FAST/)).toBeInTheDocument()
  })
})

describe('locators of other protocols', () => {
  const LOCATORS = { 'segment-routing': { srv6: { locator: { MAIN: { prefix: '2001:db8:a::/64' } } } } }

  it.each([
    ['BGP', <BgpPages key="bgp" />, 'SRv6 instead of MPLS', 'bgp', { 'system-as': '64512' }, ['srv6', 'locator']],
    ['IS-IS', <IsisPage key="isis" />, 'Segment routing (IPv6)', 'isis', { net: '49.0001.0000.0000.0001.00' }, ['segment-routing', 'srv6', 'locator']],
  ])('%s of a VRF suggests those of the router', async (_, page, group, protocol, config, path) => {
    const protocols = { [protocol]: config }
    load({ ...protocols, ...LOCATORS }, { vrf: { name: { red: { table: '100', protocols } } } })
    renderWithProviders(
      <Routes>
        <Route path="/" element={page}>
          <Route index element={<BgpNetworksPage />} />
        </Route>
      </Routes>,
      { route: '/?vrf=red' },
    )
    await click(group)
    const field = choice('Locator')
    await fill(field, 'GONE')
    expect(field).toHaveAccessibleDescription(/There is no locator GONE/)
    await fill(field, '')
    await userEvent.click(field)
    await userEvent.click(await screen.findByRole('option', { name: 'MAIN' }))
    expect(field).toHaveValue('MAIN')
    expect(field).not.toHaveAccessibleDescription(/no locator/)
    expect(screen.getByRole('link', { name: 'Protocols › Segment Routing' })).toHaveAttribute(
      'href',
      '/protocols/segment-routing',
    )
    const form = within(field.closest('form')!)
    await userEvent.click(form.getByRole('button', { name: 'Queue changes' }))
    expect(queuedOps()).toContainEqual({ op: 'set', path: ['vrf', 'name', 'red', 'protocols', protocol, ...path], value: 'MAIN' })
  })
})

describe('segment routing on a router that lacks options', () => {
  const srv6 = 'protocols segment-routing srv6'

  it('has no segment lists and no settings without any option', async () => {
    routerHas(['protocols segment-routing interface * srv6 hmac', `${srv6} locator * prefix`, `${srv6} locator * func-bits`])
    load({ 'segment-routing': {} })
    renderWithProviders(<SegmentRoutingPage />)
    await click('Add locator')
    expect(text('Prefix')).toBeInTheDocument()
    expect(text('Function (bits)')).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Format' })).not.toBeInTheDocument()
    expect(screen.queryByText('Segment lists')).not.toBeInTheDocument()
    expect(screen.queryByText('Settings')).not.toBeInTheDocument()
  })

  it('has the settings that exist', async () => {
    routerHas([`${srv6} encapsulation source-address`])
    load({ 'segment-routing': {} })
    renderWithProviders(<SegmentRoutingPage />)
    expect(await screen.findByRole('combobox', { name: 'Source address of SRv6 packets' })).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Topology for segment lists' })).not.toBeInTheDocument()
  })
})

it.each([
  ['2026.03', false],
  ['2026.11', true],
])('on %s, offers to switch off the check of the distance: %s', async (version, isOffered) => {
  onVersion(version)
  load({ mpls: { ldp: { 'router-id': '10.255.0.1', neighbor: { '10.255.0.2': {} } } } })
  renderWithProviders(<MplsPage />)
  await click('Edit LDP neighbor 10.255.0.2')
  await userEvent.type(choice('Hops, at most'), 'd')
  await waitFor(() => expect(screen.queryAllByRole('option', { name: 'disable' })).toHaveLength(isOffered ? 1 : 0))
})
