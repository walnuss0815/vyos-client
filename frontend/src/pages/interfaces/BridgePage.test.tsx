import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders, routerHas } from '../../test/testUtils'
import BridgePage from './BridgePage'

const INTERFACES = {
  bridge: {
    br0: {
      member: { interface: { eth1: { priority: '10', cost: '5' }, eth2: {} } },
      stp: {},
    },
    br1: { 'enable-vlan': {}, protocol: '802.1ad' },
    br5: {
      'enable-vlan': {},
      address: '192.0.2.1/24',
      member: { interface: { eth6: { 'native-vlan': '10' }, eth5: { 'native-vlan': '1', 'allowed-vlan': ['10', '20-29'], isolated: {} }, eth7: {} } },
      vif: { '10': {}, '40': {} },
    },
  },
}
const path = (name: string, ...rest: string[]) => ['interfaces', 'bridge', name, ...rest]

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const check = (name: string) => userEvent.click(screen.getByRole('checkbox', { name }))
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const member = (number: number) => within(screen.getByRole('group', { name: `member ${number}` }))

/** Interfaces on the router, which are up. */
const loadInterfaces = (...interfaces: ({ name: string } & Record<string, unknown>)[]) =>
  server.use(
    http.get('/api/interfaces', () =>
      HttpResponse.json({
        interfaces: interfaces.map((iface) => ({
          mtu: 1500,
          operState: 'up',
          adminState: 'up',
          addresses: [],
          ...iface,
        })),
      }),
    ),
  )

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({ data: new URL(request.url).searchParams.get('path') === 'interfaces' ? INTERFACES : {} }),
    ),
  )
})

async function open(button: string) {
  renderWithProviders(<BridgePage />)
  const target = await screen.findByRole('button', { name: button })
  await waitFor(() => expect(target).not.toHaveAttribute('aria-disabled', 'true'))
  await userEvent.click(target)
}

describe('BridgePage', () => {
  it('lists the bridges with their members and options', async () => {
    renderWithProviders(<BridgePage />)
    const br0 = within(await screen.findByRole('group', { name: 'bridge br0' }))
    expect(br0.getByText('No addresses · members eth1 (priority 10, cost 5), eth2 · STP')).toBeInTheDocument()
    expect(screen.getByText('No addresses · no members · VLAN-aware (802.1ad)')).toBeInTheDocument()
  })

  it('adds a bridge with members in one go', async () => {
    await open('Add bridge')
    await waitFor(() => expect(field('Name')).toHaveFocus())
    expect(field('Name')).toHaveValue('br2')
    expect(screen.queryByRole('textbox', { name: 'Untagged VLAN' })).not.toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'STP cost' })).not.toBeInTheDocument()
    await check('Spanning tree (STP)')
    await click('Add member')
    await fill(member(1).getByRole('combobox', { name: 'Interface' }), 'eth3')
    await fill(member(1).getByRole('textbox', { name: 'STP cost' }), '7')
    await check('VLAN-aware')
    expect(member(1).getByRole('textbox', { name: 'Untagged VLAN' })).toHaveValue('1')
    expect(member(1).getByText(/^Access port:/)).toBeInTheDocument()
    await fill(member(1).getByRole('combobox', { name: 'Tagged VLANs' }), '10-19')
    expect(member(1).getByText(/^Trunk:/)).toBeInTheDocument()
    await click('Other bridge options')
    await userEvent.selectOptions(choice('VLAN protocol'), '802.1ad')
    await click('Queue changes')

    expect(queuedOps()).toEqual([
      { op: 'set', path: path('br2', 'stp') },
      { op: 'set', path: path('br2', 'enable-vlan') },
      { op: 'set', path: path('br2', 'protocol'), value: '802.1ad' },
      { op: 'set', path: path('br2', 'member', 'interface', 'eth3', 'cost'), value: '7' },
      { op: 'set', path: path('br2', 'member', 'interface', 'eth3', 'native-vlan'), value: '1' },
      { op: 'set', path: path('br2', 'member', 'interface', 'eth3', 'allowed-vlan'), value: '10-19', additive: true },
    ])
  })

  it('shows the VLANs of the ports like a switch', async () => {
    renderWithProviders(<BridgePage />)
    const br5 = within(await screen.findByRole('group', { name: 'bridge br5' }))
    expect(br5.getAllByRole('table')).toHaveLength(2)
    const rows = within(br5.getAllByRole('table')[0]).getAllByRole('row').slice(1)
    expect(rows.map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent))).toEqual([
      ['eth5', 'Trunk', '1', '10, 20-29', 'isolated'],
      ['eth6', 'Access port', '10', '', ''],
      ['eth7', 'No VLANs', '', '', ''],
    ])
    expect(br5.getByText('192.0.2.1/24 · VLAN-aware')).toBeInTheDocument()
    expect(br5.getByText(/no member carries VLAN 40/i)).toBeInTheDocument()
  })

  it('warns if nobody reaches the addresses of the bridge', async () => {
    await open('Edit bridge br5')
    expect(screen.getByRole('alert')).toHaveTextContent(/^No member carries VLAN 40/)
    await fill(member(2).getByRole('textbox', { name: 'Untagged VLAN' }), '')
    expect(member(2).getByText(/this port carries nothing/)).toBeInTheDocument()
    await click('Remove member 1')
    expect(screen.getByRole('alert')).toHaveTextContent(/addresses of the bridge itself are in VLAN 1.*No member carries VLAN 10 and 40/)
  })

  it("doesn't switch VLAN-aware off while the bridge has VLANs", async () => {
    await open('Edit bridge br5')
    await check('VLAN-aware')
    expect(screen.getByText('Delete the VLANs of the bridge first: 10 and 40.')).toBeInTheDocument()
    await click('Queue changes')
    expect(queuedOps()).toEqual([])
  })

  it('has the options of STP and multicast', async () => {
    await open('Edit bridge br1')
    expect(screen.queryByRole('button', { name: 'Spanning tree options' })).not.toBeInTheDocument()
    await check('Spanning tree (STP)')
    await click('Spanning tree options')
    await fill(field('Forwarding delay (seconds)'), '31')
    expect(screen.getByText('Enter a number from 2 to 30.')).toBeInTheDocument()
    await fill(field('Forwarding delay (seconds)'), '4')
    await click('Multicast (IGMP and MLD)')
    await check('Only to members that asked for it (snooping)')
    await click('Add member')
    await fill(member(1).getByRole('combobox', { name: 'Interface' }), 'eth9')
    await userEvent.selectOptions(member(1).getByRole('combobox', { name: 'STP guard' }), 'BPDU')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('br1', 'stp') },
      { op: 'set', path: path('br1', 'forwarding-delay'), value: '4' },
      { op: 'set', path: path('br1', 'igmp', 'snooping') },
      { op: 'set', path: path('br1', 'member', 'interface', 'eth9', 'native-vlan'), value: '1' },
      { op: 'set', path: path('br1', 'member', 'interface', 'eth9', 'bpdu-guard') },
    ])
  })

  it('shows the state of the ports and who is the root bridge', async () => {
    const port = (name: string, state: string, overrides = {}) => ({ name, bridgePort: { bridge: 'br0', state }, ...overrides })
    loadInterfaces(
      { name: 'br0', bridge: { stp: true, root: false } },
      port('eth1', 'forwarding'),
      port('eth2', 'blocking'),
      port('eth3', 'disabled'),
      port('eth4', 'disabled', { adminState: 'down' }),
      port('eth5', 'new'),
      { name: 'br1', bridge: { stp: false, root: true } },
    )
    renderWithProviders(<BridgePage />)
    const card = await screen.findByRole('group', { name: 'bridge br0' })
    await within(card).findByText('Another device is the root bridge.')
    expect(card).toHaveTextContent(/eth1Forwardingeth2Blockingeth3No linketh4Disabledeth5Unknown/)
    expect(screen.getByRole('group', { name: 'bridge br1' })).not.toHaveTextContent('root bridge')
  })

  it('queues nothing for members that stay the same', async () => {
    await open('Edit bridge br0')
    await userEvent.click(member(1).getByRole('textbox', { name: 'STP priority' }))
    await userEvent.tab()
    await click('Queue changes')
    expect(queuedOps()).toEqual([])
  })

  it('changes and removes members', async () => {
    await open('Edit bridge br0')
    await fill(member(1).getByRole('textbox', { name: 'STP priority' }), '20')
    await click('Remove member 2')
    await check('Spanning tree (STP)')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: path('br0', 'stp') },
      { op: 'delete', path: path('br0', 'member', 'interface', 'eth2') },
      { op: 'set', path: path('br0', 'member', 'interface', 'eth1', 'priority'), value: '20' },
    ])
  })

  it.each([
    ['', 'Enter an interface.'],
    ['lo', "The loopback interface can't be a member."],
    ['eth2', 'Already in the list. Enter another one.'],
  ])('rejects the member "%s"', async (name, error) => {
    await open('Edit bridge br0')
    await click('Add member')
    if (name) await fill(member(3).getByRole('combobox', { name: 'Interface' }), name)
    await click('Queue changes')
    expect(screen.getByText(error)).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
  })

  it('says what a bridge needs before it can have VLANs', async () => {
    await open('Add VLAN to br0')
    expect(screen.getByRole('alert')).toHaveTextContent(/only accepts vlans/i)
    await click('Cancel')
    await click('Add VLAN to br1')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await fill(field('VLAN ID'), '1')
    expect(screen.getByText(/enter a number from 2 to 4094/i)).toBeInTheDocument()
  })

  it('deletes a bridge', async () => {
    await open('Delete bridge br0')
    expect(queuedOps()).toEqual([{ op: 'delete', path: path('br0') }])
  })
})

it('leaves out the options of a member that the router lacks', async () => {
  routerHas(['member interface * isolated', 'member interface * cost', 'stp'].map((option) => `interfaces bridge * ${option}`))
  await open('Edit bridge br0')
  expect(member(1).getByLabelText('Isolated')).toBeInTheDocument()
  expect(member(1).queryByLabelText("Don't learn addresses")).not.toBeInTheDocument()
})
