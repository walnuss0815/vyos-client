import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders, routerHas } from '../../test/testUtils'
import InterfacesPage from './InterfacesPage'
import MatchGroupsPage from './MatchGroupsPage'
import PoliciesPage from './PoliciesPage'
import PolicyPage from './PolicyPage'

const QOS = {
  interface: { eth0: { egress: 'WAN-OUT' } },
  policy: {
    shaper: {
      'WAN-OUT': {
        bandwidth: '10mbit',
        default: { bandwidth: '5mbit' },
        class: {
          '10': {
            bandwidth: '1mbit',
            'match-group': 'VOICE',
            match: { arp: { ether: { protocol: 'arp' } }, syn: { ip: { tcp: { syn: {} } } } },
          },
        },
      },
    },
    limiter: { 'WAN-IN': { default: { bandwidth: '50mbit' } } },
    'priority-queue': { LAB: { description: 'Old' } },
    'rate-control': { SLOW: { bandwidth: '1mbit' } },
    'drop-tail': { SHORT: {} },
  },
  'traffic-match-group': { VOICE: { match: { a: { ip: { dscp: 'EF' } } } }, ALL: { 'match-group': 'VOICE' } },
}
const path = (...rest: string[]) => ['qos', ...rest]

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
// An empty list has its add button twice.
const click = (name: string) => userEvent.click(screen.getAllByRole('button', { name })[0])
const queue = () => userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Queue changes' }))
const cells = (table: HTMLElement) =>
  within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    )
const region = (name: string) => screen.getByRole('region', { name })
const load = (qos: unknown) =>
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      const isQos = new URL(request.url).searchParams.get('path') === 'qos'
      return HttpResponse.json({ data: isQos ? qos : {} })
    }),
  )

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load(QOS)
  server.use(
    http.get('/api/qos/shaper-status', ({ request }) => {
      const name = new URL(request.url).searchParams.get('interface')
      const row = { class: 'root', type: 'htb', bandwidth: '10.000 Mb', maxBw: '10.000 Mb', bytes: '5  B', packets: '7' }
      return HttpResponse.json({ interface: name, policyName: 'WAN-OUT', classes: [{ ...row, drops: '1', queued: '2' }] })
    }),
  )
})

async function open(page: string, button?: string) {
  renderWithProviders(
    <Routes>
      <Route path="/qos/policies" element={<PoliciesPage />} />
      <Route path="/qos/policies/:type/:name" element={<PolicyPage />} />
      <Route path="/qos/interfaces" element={<InterfacesPage />} />
      <Route path="/qos/match-groups" element={<MatchGroupsPage />} />
    </Routes>,
    { route: `/qos/${page}` },
  )
  await screen.findAllByRole('table')
  if (button) await click(button)
}

describe('PoliciesPage', () => {
  it('lists the policies of all types in one table', async () => {
    await open('policies')
    expect(cells(region('Policies')).map((row) => row.slice(0, -1))).toEqual([
      ['LAB', 'Priority queue', '', '0', 'nothing', 'Old'],
      ['SHORT', 'Drop tail', '', '', 'nothing', ''],
      ['SLOW', 'Rate control', '1mbit', '', 'nothing', ''],
      ['WAN-IN', 'Limiter', '50mbit', '0', 'nothing', ''],
      ['WAN-OUT', 'Shaper', '10mbit', '1', 'eth0', ''],
    ])
  })

  it('shows the live status of shapers', async () => {
    await open('policies')
    await waitFor(() =>
      expect(cells(region('Live status'))).toEqual([
        ['eth0', 'all', 'htb', '10.000 Mb', '10.000 Mb', '5  B', '7', '1', '2'],
      ]),
    )
  })

  it('shows the live status of CAKE with its delays', async () => {
    load({ interface: { eth1: { egress: 'FAIR' } }, policy: { cake: { FAIR: {} } } })
    server.use(
      http.get('/api/qos/cake-status', () => {
        const row = { type: 'cake', bandwidth: '', maxBw: '', packets: '7', drops: '1', queued: '0' }
        const classes = [
          { ...row, class: 'root', bytes: '2048' },
          { ...row, class: 'Voice', bandwidth: '2500Kbit', bytes: '0', delay: '18us' },
        ]
        return HttpResponse.json({ interface: 'eth1', policyName: '', classes })
      }),
    )
    await open('policies')
    await waitFor(() =>
      expect(cells(region('Live status'))).toEqual([
        ['eth1', 'all', 'cake', '', '', '2.00 KB', '7', '1', '0', ''],
        ['eth1', 'Voice', 'cake', '2500Kbit', '', '0 B', '7', '1', '0', '18us'],
      ]),
    )
  })

  it('adds an emulator, whose reordering needs a delay', async () => {
    await open('policies', 'Add policy')
    await userEvent.selectOptions(choice('Type'), 'network-emulator')
    await fill(field('Name'), 'BAD')
    await fill(field('Out of order (%)'), '5')
    expect(field('Out of order (%)')).toHaveAccessibleDescription('Needs a delay.')
    await fill(field('Delay (ms)'), '100')
    await fill(field('Lost packets (%)'), '2')
    await queue()
    const base = path('policy', 'network-emulator', 'BAD')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...base, 'delay'], value: '100' },
      { op: 'set', path: [...base, 'loss'], value: '2' },
      { op: 'set', path: [...base, 'reordering'], value: '5' },
    ])
  })

  it('sets when random-detect drops packets of each importance', async () => {
    load({ policy: { 'random-detect': { RED: { precedence: { '0': { 'maximum-threshold': '30' } } } } } })
    await open('policies', 'Edit QoS policy RED')
    expect(field('IP precedence')).toHaveAttribute('readonly')
    await fill(field('Drop from (packets)'), '30')
    expect(field('Drop most at (packets)')).toHaveAccessibleDescription(/^Has to be more than 30/)
    await fill(field('Drop from (packets)'), '10')
    await click('Add precedence')
    const second = within(screen.getByRole('group', { name: 'precedence 2' }))
    expect(second.getByRole('textbox', { name: 'IP precedence' })).toHaveValue('1')
    await fill(second.getByRole('textbox', { name: 'Queue length (packets)' }), '17')
    expect(second.getByText("Can't be more than the length of the queue.")).toBeInTheDocument()
    await fill(second.getByRole('textbox', { name: 'Queue length (packets)' }), '60')
    await queue()
    const base = path('policy', 'random-detect', 'RED', 'precedence')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...base, '0', 'minimum-threshold'], value: '10' },
      { op: 'set', path: [...base, '1', 'queue-limit'], value: '60' },
    ])
  })

  it('adds a shaper with what VyOS needs', async () => {
    await open('policies', 'Add policy')
    await fill(field('Name'), 'SHORT')
    await queue()
    expect(field('Name')).toHaveAccessibleDescription('SHORT already exists. Enter another one.')
    const defaults = within(screen.getByRole('group', { name: 'Traffic without a class' }))
    expect(defaults.getByRole('textbox', { name: 'Bandwidth' })).toHaveAccessibleDescription('Enter a bandwidth.')
    await fill(field('Name'), 'LAN')
    await fill(defaults.getByRole('textbox', { name: 'Bandwidth' }), 'fast')
    expect(defaults.getByRole('textbox', { name: 'Bandwidth' })).toHaveAccessibleDescription(/Enter a rate/)
    await fill(defaults.getByRole('textbox', { name: 'Bandwidth' }), '50%')
    await queue()
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('policy', 'shaper', 'LAN', 'default', 'bandwidth'), value: '50%' },
    ])
  })

  it('adds and edits a policy without classes in the drawer', async () => {
    await open('policies', 'Add policy')
    await userEvent.selectOptions(choice('Type'), 'cake')
    await fill(field('Name'), 'HOME')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Drop needless ACKs' }))
    await queue()
    await click('Edit QoS policy SLOW')
    expect(field('Type')).toHaveAttribute('readonly')
    await fill(field('Longest delay (ms)'), '100')
    await queue()
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('policy', 'cake', 'HOME', 'ack-filter') },
      { op: 'set', path: path('policy', 'rate-control', 'SLOW', 'latency'), value: '100' },
    ])
  })

  it('names the interfaces that use a policy, also queued ones', async () => {
    usePendingChangesStore
      .getState()
      .add({ op: { op: 'set', path: path('interface', 'eth5', 'egress'), value: 'WAN-OUT' }, label: '' })
    await open('policies', 'Delete QoS policy WAN-OUT')
    expect(screen.getByText(/Still used by eth0, eth5/)).toBeInTheDocument()
    await click('Delete')
    expect(screen.getByText('There is no policy WAN-OUT, but eth0 uses it.')).toBeInTheDocument()
    expect(screen.getByText('Still in use')).toBeInTheDocument()
  })
})

describe('PolicyPage', () => {
  it('says which interfaces use the policy, or that none does', async () => {
    await open('policies/shaper/WAN-OUT')
    expect(screen.getByText('eth0')).toBeInTheDocument()
    expect(screen.queryByText('Not used')).not.toBeInTheDocument()
    cleanup()

    await open('policies/priority-queue/LAB')
    expect(screen.getByText('Not used')).toBeInTheDocument()
  })

  it('shows classes with all conditions of their matches', async () => {
    await open('policies/shaper/WAN-OUT')
    expect(cells(region('Classes'))[0].slice(0, -1)).toEqual([
      '10',
      '',
      'Ethernet arp; SYN; group VOICE',
      'fq-codel',
      '1mbit',
    ])
  })

  it('adds a class with matches in one go', async () => {
    await open('policies/shaper/WAN-OUT', 'Add class')
    expect(field('Class number')).toHaveValue('20')
    await fill(within(screen.getByRole('dialog')).getByRole('textbox', { name: 'Bandwidth' }), '2mbit')
    await userEvent.selectOptions(within(screen.getByRole('dialog')).getByRole('combobox', { name: 'Queue' }), 'drop-tail')
    await click('Add match')
    const match = within(screen.getByRole('group', { name: 'match 1' }))
    await fill(match.getByRole('textbox', { name: 'Name' }), 'dns')
    await userEvent.click(match.getByRole('button', { name: 'IPv4' }))
    await fill(match.getByRole('textbox', { name: 'Destination port' }), '53')
    await queue()
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('policy', 'shaper', 'WAN-OUT', 'class', '20', 'bandwidth'), value: '2mbit' },
      { op: 'set', path: path('policy', 'shaper', 'WAN-OUT', 'class', '20', 'queue-type'), value: 'drop-tail' },
      { op: 'set', path: path('policy', 'shaper', 'WAN-OUT', 'class', '20', 'match', 'dns') },
      {
        op: 'set',
        path: path('policy', 'shaper', 'WAN-OUT', 'class', '20', 'match', 'dns', 'ip', 'destination', 'port'),
        value: '53',
      },
    ])
  }, 15_000)

  it('refuses matches that VyOS refuses', async () => {
    await open('policies/shaper/WAN-OUT', 'Edit class 10')
    const syn = within(screen.getByRole('group', { name: 'match 2' }))
    await userEvent.click(syn.getByRole('button', { name: 'IPv6' }))
    const ipv6 = within(syn.getByRole('group', { name: 'IPv6' }))
    await fill(ipv6.getByRole('textbox', { name: 'Source port' }), '53')
    expect(ipv6.getByRole('textbox', { name: 'Source address' })).toHaveAccessibleDescription(/can't be combined/)
    await userEvent.click(syn.getByRole('button', { name: 'Interface, VLAN and mark' }))
    await fill(syn.getByRole('textbox', { name: 'VLAN' }), '10')
    expect(syn.getByRole('textbox', { name: 'VLAN' })).toHaveAccessibleDescription(/Add another match/)
  })

  it('keeps to the numbers that the type allows', async () => {
    await open('policies/priority-queue/LAB', 'Add class')
    expect(field('Class number')).toHaveValue('1')
    await fill(field('Class number'), '8')
    expect(field('Class number')).toHaveAccessibleDescription('Enter a number from 1 to 7.')
  })

  it('changes the description and the default class', async () => {
    await open('policies/priority-queue/LAB')
    await fill(field('Description'), 'New')
    await userEvent.selectOptions(choice('Queue'), 'fair-queue')
    await fill(field('Queue length (packets)'), '500')
    expect(field('Queue length (packets)')).toHaveAccessibleDescription('Enter a number from 1 to 127.')
    await fill(field('Queue length (packets)'), '100')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('policy', 'priority-queue', 'LAB', 'description'), value: 'New' },
      { op: 'set', path: path('policy', 'priority-queue', 'LAB', 'default', 'queue-type'), value: 'fair-queue' },
      { op: 'set', path: path('policy', 'priority-queue', 'LAB', 'default', 'queue-limit'), value: '100' },
    ])
  })
})

describe('InterfacesPage', () => {
  it('needs a policy, and offers those for each direction', async () => {
    await open('interfaces', 'Add QoS interface')
    await fill(choice('Interface'), 'eth1')
    await queue()
    expect(choice('Outgoing traffic')).toHaveAccessibleDescription('Choose a policy for at least one direction.')
    const options = (name: string) =>
      within(choice(name))
        .getAllByRole('option')
        .map((option) => option.textContent)
    expect(options('Outgoing traffic')).toEqual(['No policy', 'LAB', 'SHORT', 'SLOW', 'WAN-OUT'])
    expect(options('Incoming traffic')).toEqual(['No policy', 'WAN-IN'])
    await userEvent.selectOptions(choice('Incoming traffic'), 'WAN-IN')
    await queue()
    expect(queuedOps()).toEqual([{ op: 'set', path: path('interface', 'eth1', 'ingress'), value: 'WAN-IN' }])
  })

  it('says what the policies still need as soon as one is used', async () => {
    load({ policy: { 'rate-control': { SLOW: {} } } })
    await open('interfaces')
    await userEvent.click(screen.getAllByRole('button', { name: 'Add QoS interface' })[0])
    await fill(choice('Interface'), 'eth1')
    await userEvent.selectOptions(choice('Outgoing traffic'), 'SLOW')
    await queue()
    expect(screen.getByText('Policy SLOW needs a bandwidth.')).toBeInTheDocument()
  })
})

describe('MatchGroupsPage', () => {
  it('shows matches, references and users', async () => {
    await open('match-groups')
    expect(cells(screen.getByRole('table')).map((row) => row.slice(0, -1))).toEqual([
      ['ALL', 'group VOICE', 'nothing', ''],
      ['VOICE', 'DSCP EF', 'policy WAN-OUT class 10, match group ALL', ''],
    ])
  })

  it('adds a group with a match in one go', async () => {
    await open('match-groups', 'Add match group')
    await fill(field('Name'), 'CAMERAS')
    await click('Add match')
    const match = within(screen.getByRole('group', { name: 'match 1' }))
    await fill(match.getByRole('textbox', { name: 'Name' }), 'vlan')
    expect(match.queryByRole('button', { name: 'Ethernet' })).not.toBeInTheDocument()
    await userEvent.click(match.getByRole('button', { name: 'VLAN and mark' }))
    await fill(match.getByRole('textbox', { name: 'VLAN' }), '60')
    await queue()
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('traffic-match-group', 'CAMERAS') },
      { op: 'set', path: path('traffic-match-group', 'CAMERAS', 'match', 'vlan', 'vif'), value: '60' },
    ])
  })

  it('names the users of a group before it is deleted', async () => {
    await open('match-groups', 'Delete QoS match group VOICE')
    expect(screen.getByText(/Still used by policy WAN-OUT class 10, match group ALL/)).toBeInTheDocument()
  })
})

it('leaves out the options that the router lacks for this type of policy', async () => {
  load(QOS)
  routerHas([
    ...['bandwidth', 'description', 'rtt', 'flow-isolation'].map((option) => `qos policy cake * ${option}`),
    ...['bandwidth', 'default bandwidth', 'default ceiling', 'class * bandwidth'].map((o) => `qos policy shaper * ${o}`),
  ])
  renderWithProviders(<PoliciesPage />)
  await userEvent.click((await screen.findAllByRole('button', { name: 'Add policy' }))[0])
  const drawer = within(screen.getByRole('dialog'))
  expect(field('Name')).toBeInTheDocument()
  expect(drawer.queryByLabelText('Description')).not.toBeInTheDocument()
  expect(drawer.getByRole('textbox', { name: 'Up to' })).toBeInTheDocument()

  await userEvent.selectOptions(choice('Type'), 'cake')
  expect(field('Description')).toBeInTheDocument()
  expect(field('Round trip (ms)')).toBeInTheDocument()
  expect(choice('Fairness between')).toBeInTheDocument()
  expect(drawer.queryByRole('checkbox')).not.toBeInTheDocument()
})

it('replaces the fairness of CAKE where it is a node', async () => {
  load({ policy: { cake: { HOME: { bandwidth: '50mbit', 'flow-isolation': { 'dual-src-host': {}, nat: {} } } } } })
  routerHas(['bandwidth', 'flow-isolation dual-src-host', 'flow-isolation flow', 'flow-isolation nat'].map((o) => `qos policy cake * ${o}`))
  renderWithProviders(<PoliciesPage />)
  await userEvent.click(await screen.findByRole('button', { name: 'Edit QoS policy HOME' }))
  expect(choice('Fairness between')).toHaveValue('dual-src-host')
  expect(screen.getByRole('checkbox', { name: 'Look behind NAT' })).toBeChecked()
  expect(screen.queryByLabelText("Don't split large packets")).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Drop needless ACKs')).not.toBeInTheDocument()

  await userEvent.selectOptions(choice('Fairness between'), 'flow')
  await queue()
  const isolation = path('policy', 'cake', 'HOME', 'flow-isolation')
  expect(queuedOps()).toEqual([
    { op: 'set', path: [...isolation, 'flow'] },
    { op: 'delete', path: [...isolation, 'dual-src-host'] },
  ])
})
