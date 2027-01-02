import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders, routerHas } from '../../test/testUtils'
import EthernetPage from './EthernetPage'

const INTERFACES = {
  ethernet: {
    eth1: {
      address: ['192.0.2.1/24', '2001:db8::1/64'],
      description: 'LAN',
      vrf: 'red',
      mtu: '1400',
      vif: { '100': { description: 'Guests', disable: {} }, '20': { address: 'dhcp' } },
    },
    eth7: { description: 'old card' },
  },
}
const VRFS = { name: { red: { table: '100' }, blue: { table: '200' } } }
const ETH1 = ['interfaces', 'ethernet', 'eth1']

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const card = (name: string) => screen.getByRole('group', { name: `Ethernet port ${name}` })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })

const live = (name: string, address?: string) => ({
  name,
  mtu: 1500,
  operState: 'up',
  adminState: 'up',
  addresses: address ? [{ family: 'inet', address, prefixLen: 24, scope: 'global' }] : [],
})
const loadPorts = (...interfaces: ReturnType<typeof live>[]) =>
  server.use(http.get('/api/interfaces', () => HttpResponse.json({ interfaces })))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({ data: new URL(request.url).searchParams.get('path') === 'vrf' ? VRFS : INTERFACES }),
    ),
  )
  loadPorts(live('eth10'), live('eth1'), live('eth1.20'), live('wlan0'), live('bond0'), live('eth0'))
})

async function open(button: string) {
  renderWithProviders(<EthernetPage />)
  const target = await screen.findByRole('button', { name: button })
  await waitFor(() => expect(target).not.toHaveAttribute('aria-disabled', 'true'))
  await userEvent.click(target)
}

describe('EthernetPage', () => {
  it('lists the ports of the router and of the configuration', async () => {
    renderWithProviders(<EthernetPage />)
    await screen.findByRole('group', { name: 'Ethernet port eth0' })

    expect(screen.getAllByRole('heading').map((heading) => heading.textContent)).toEqual([
      'eth0',
      'eth1',
      'eth7',
      'eth10',
    ])
    expect(within(card('eth7')).getByText('Not present')).toBeInTheDocument()
    expect(screen.getAllByText('Not present')).toHaveLength(1)
    expect(within(card('eth0')).getByText('No addresses')).toBeInTheDocument()
    expect(within(card('eth1')).getByText('LAN')).toBeInTheDocument()
    expect(
      within(card('eth1')).getByText('192.0.2.1/24, 2001:db8::1/64 · VRF red · MTU 1400'),
    ).toBeInTheDocument()
    const rows = within(card('eth1')).getAllByRole('row').slice(1)
    expect(rows.map((row) => within(row).getAllByRole('cell')[0].textContent)).toEqual(['20', '100Disabled'])
    expect(screen.queryByRole('button', { name: /(add|delete) ethernet port/i })).not.toBeInTheDocument()
  })

  it('shows the configured ports if only the live state is missing', async () => {
    server.use(http.get('/api/interfaces', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<EthernetPage />)

    expect(await screen.findByRole('alert')).toHaveTextContent(/failed to load interface configuration/i)
    expect(card('eth1')).toBeInTheDocument()
    expect(screen.queryByText('Not present')).not.toBeInTheDocument()
  })

  it('queues only what was changed, together with addresses', async () => {
    await open('Edit Ethernet port eth1')
    await waitFor(() => expect(field('Description')).toHaveFocus())
    expect(field('Name')).toHaveAttribute('readonly')
    await fill(field('Description'), 'Office')
    await fill(choice('VRF'), 'blue')
    await click('Remove 192.0.2.1/24')
    await fill(choice('Addresses'), 'dhcp')
    await click('Queue changes')

    expect(queuedOps()).toEqual([
      { op: 'set', path: [...ETH1, 'description'], value: 'Office' },
      { op: 'set', path: [...ETH1, 'address'], value: 'dhcp', additive: true },
      { op: 'delete', path: [...ETH1, 'address'], value: '192.0.2.1/24' },
      { op: 'set', path: [...ETH1, 'vrf'], value: 'blue' },
    ])
    expect(within(card('eth1')).getByText('Changed')).toBeInTheDocument()
    expect(within(card('eth1')).getByText(/2001:db8::1\/64, dhcp · VRF blue/)).toBeInTheDocument()
  })

  it('marks a port that gets its first options as changed, not as new', async () => {
    await open('Edit Ethernet port eth0')
    await fill(field('Description'), 'WAN')
    await click('Queue changes')
    expect(within(card('eth0')).getByText('Changed')).toBeInTheDocument()
  })

  it('offers to restore a port whose configuration is queued for deletion', async () => {
    usePendingChangesStore.getState().add({ op: { op: 'delete', path: ETH1 }, label: '' })
    await open('Restore Ethernet port eth1')
    expect(queuedOps()).toEqual([])
  })

  it.each([
    ['Addresses', '192.0.2.5', /enter an address with a prefix length/i],
    ['MTU', '20', 'Enter a number from 68 to 16000.'],
    ['MAC address', '00:53', /enter a mac address/i],
  ])('rejects the %s %s', async (label, value, error) => {
    await open('Edit Ethernet port eth0')
    await fill(screen.getByLabelText(label, { selector: 'input:not([type="hidden"])' }), value)
    await click('Queue changes')
    expect(screen.getByText(error)).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
  })

  it('shows the live state in the drawer, with a lease only for DHCP on the router', async () => {
    // Only queued, so there can't be a lease yet.
    usePendingChangesStore.getState().add({ op: { op: 'set', path: [...ETH1, 'address'], value: 'dhcp', additive: true }, label: '' })
    await open('Edit Ethernet port eth1')
    const panel = () => screen.getByRole('region', { name: 'Live state' })
    expect(await within(panel()).findByText(/1 × up, 0 × down/)).toBeInTheDocument()
    expect(panel()).not.toHaveTextContent('From the provider')
    await click('Cancel')

    await click('Edit VLAN 20 of eth1')
    expect(panel()).toHaveTextContent('From the provider')
  })

  it('says that VyOS rejects changes to a port that is not there', async () => {
    await open('Edit Ethernet port eth7')
    expect(screen.getByRole('alert')).toHaveTextContent(/doesn't have this port/i)
  })

  it('warns only about the interface that the browser uses', async () => {
    // jsdom's address is localhost.
    server.use(
      http.get('/api/config/tree', () =>
        HttpResponse.json({ data: { ethernet: { eth0: {}, eth1: {} } } }),
      ),
    )
    loadPorts(live('eth0', 'localhost'), live('eth1', '192.0.2.1'))
    await open('Edit Ethernet port eth0')
    expect(screen.getByRole('alert')).toHaveTextContent(/connected to this app through eth0/i)
    await click('Cancel')
    await click('Edit Ethernet port eth1')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('warning about the connection of the browser', () => {
  const config = {
    ethernet: { eth1: { vif: { '50': {} } }, eth2: {}, eth3: {} },
    bonding: { bond0: { member: { interface: ['eth2'] }, vif: { '20': {} } } },
    bridge: { br0: { member: { interface: { eth1: {} } }, vif: { '70': {} } } },
  }
  const ports = ['eth1', 'eth2', 'eth3'].map((name) => live(name))

  // jsdom's address is localhost.
  it.each([
    ['eth1.50', 'Ethernet port eth1'],
    ['br0', 'Ethernet port eth1'],
    ['br0.70', 'Ethernet port eth1'],
    ['bond0', 'Ethernet port eth2'],
    ['bond0.20', 'Ethernet port eth2'],
  ])('names %s as the reason for %s, and not for another port', async (own, target) => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: config })))
    loadPorts(...ports, live(own, 'localhost'))
    await open(`Edit ${target}`)
    expect(screen.getByRole('alert')).toHaveTextContent(`through ${own}, which runs over this interface.`)
    await click('Cancel')
    await click('Edit Ethernet port eth3')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('does not warn for a VLAN when its parent has the address', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: config })))
    loadPorts(live('eth1', 'localhost'))
    await open('Edit VLAN 50 of eth1')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('goes by the members on the router, not by the queued ones', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: config })))
    loadPorts(...ports, live('bond0', 'localhost'))
    const path = ['interfaces', 'bonding', 'bond0', 'member', 'interface']
    usePendingChangesStore.getState().add({ op: { op: 'delete', path, value: 'eth2' }, label: '' })
    await open('Edit Ethernet port eth2')
    expect(screen.getByRole('alert')).toHaveTextContent('through bond0')
  })
})

describe('the internet connection', () => {
  const group = (name: string) => userEvent.click(screen.getByRole('button', { name }))
  const entry = (name: string) => within(screen.getByRole('group', { name }))
  const PREFIX = 'IPv6 for your networks (prefix delegation)'

  it('offers DHCP options only with DHCP, and warns about the default route', async () => {
    await open('Edit Ethernet port eth0')
    expect(screen.queryByRole('button', { name: 'DHCP options' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: PREFIX })).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    await fill(choice('Addresses'), 'dhcp')
    await group('DHCP options')
    expect(screen.getByRole('alert')).toHaveTextContent(/can change the default route.*safe apply/i)
    await fill(field('Client ID'), 'customer 1')
    await fill(field('Vendor class'), 'x|y')
    await click('Queue changes')
    expect(screen.getByText(/use only letters, digits, spaces/i)).toBeInTheDocument()
    await fill(field('Vendor class'), 'aa:bb:cc')
    await userEvent.click(screen.getByRole('checkbox', { name: 'No default route' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await click('Queue changes')
    const path = (...rest: string[]) => ['interfaces', 'ethernet', 'eth0', ...rest]
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('address'), value: 'dhcp', additive: true },
      { op: 'set', path: path('dhcp-options', 'client-id'), value: 'customer 1' },
      { op: 'set', path: path('dhcp-options', 'vendor-class-id'), value: 'aa:bb:cc' },
      { op: 'set', path: path('dhcp-options', 'no-default-route') },
    ])
  })

  it('gives parts of a prefix to networks', async () => {
    await open('Edit VLAN 20 of eth1')
    await group(PREFIX)
    expect(screen.getByRole('button', { name: /also need router advertisements with the prefix ::\/64/ })).toBeInTheDocument()
    await click('Add request')
    expect(screen.getByText(/room for 256 networks, the parts 0 to 255/)).toBeInTheDocument()
    // DHCPv6 alone gives no route.
    expect(screen.getByRole('alert')).toHaveTextContent(/no route to the internet/)
    await click('Queue changes')
    expect(screen.getByText('Add at least one network.')).toBeInTheDocument()

    await click('Add network')
    await fill(entry('network 1').getByRole('combobox', { name: 'Interface' }), 'eth10')
    await click('Add network')
    const second = entry('network 2')
    expect(second.getByRole('textbox', { name: 'Part' })).toHaveValue('1')
    await fill(second.getByRole('combobox', { name: 'Interface' }), 'eth77')
    await fill(second.getByRole('textbox', { name: 'Part' }), '0')
    await click('Queue changes')
    expect(screen.getByText('There is no interface eth77.')).toBeInTheDocument()
    expect(screen.getAllByText(/already gets this part/)).toHaveLength(2)

    await fill(second.getByRole('combobox', { name: 'Interface' }), 'bond0')
    await fill(second.getByRole('textbox', { name: 'Part' }), '256')
    expect(screen.getByText(/only has the parts 0 to 255/)).toBeInTheDocument()
    await fill(second.getByRole('textbox', { name: 'Part' }), '9')
    await group('IPv6 options')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Get an address by itself (SLAAC)' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await click('Queue changes')

    const vlan = [...ETH1, 'vif', '20']
    const pd = [...vlan, 'dhcpv6-options', 'pd', '0']
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...vlan, 'ipv6', 'address', 'autoconf'] },
      { op: 'set', path: [...pd, 'length'], value: '56' },
      { op: 'set', path: [...pd, 'interface', 'eth10', 'sla-id'], value: '0' },
      { op: 'set', path: [...pd, 'interface', 'eth10', 'address'], value: '1' },
      { op: 'set', path: [...pd, 'interface', 'bond0', 'sla-id'], value: '9' },
      { op: 'set', path: [...pd, 'interface', 'bond0', 'address'], value: '1' },
    ])
  })

  it('has the options that all interfaces share', async () => {
    await open('Edit Ethernet port eth1')
    await group('Packet size of TCP (MSS)')
    await fill(choice('IPv4 MSS'), 'clamp-mss-to-pmtu')
    await group('IPv4 options')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Answer ARP for other networks' }))
    await group('Copy or redirect traffic')
    await fill(choice('Copy incoming traffic to'), 'eth1')
    expect(screen.getByText('Choose another interface than this one.')).toBeInTheDocument()
    await fill(choice('Copy incoming traffic to'), 'eth10')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...ETH1, 'ip', 'adjust-mss'], value: 'clamp-mss-to-pmtu' },
      { op: 'set', path: [...ETH1, 'ip', 'enable-proxy-arp'] },
      { op: 'set', path: [...ETH1, 'mirror', 'ingress'], value: 'eth10' },
    ])
    expect(within(card('eth1')).getByText(/copied to eth10/)).toBeInTheDocument()
  })
})

describe('the network card', () => {
  const group = (name: string) => userEvent.click(screen.getByRole('button', { name }))

  it('offers what the card can do', async () => {
    await open('Edit Ethernet port eth1')
    await group('Speed and flow control')
    expect(await within(choice('Speed')).findByRole('option', { name: 'Automatic (now 1 Gbit/s)' })).toBeInTheDocument()
    expect(within(choice('Speed')).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Automatic (now 1 Gbit/s)',
      '100 Mbit/s, half duplex',
      '100 Mbit/s',
      '1 Gbit/s',
    ])
    await userEvent.selectOptions(choice('Speed'), '1 Gbit/s')
    await group('Offloading')
    // RX, LRO and forwarding: VyOS accepts them and does nothing.
    expect(screen.getAllByRole('button', { name: "This card can't change it." })).toHaveLength(3)
    expect(screen.queryByText(/this card can't change LRO/i)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: /\(LRO\)/ }))
    expect(screen.getByText(/this card can't change LRO\. VyOS accepts it anyway/i)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: /\(LRO\)/ }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'Join received packets (GRO)' }))
    await group('Ring buffers')
    await fill(field('Incoming packets'), '5000')
    expect(screen.getByText('Enter a number from 80 to 4096.')).toBeInTheDocument()
    await fill(field('Incoming packets'), '1024')
    await group('Interrupts (coalescing)')
    await fill(field('Incoming: wait (µs)'), '8')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...ETH1, 'speed'], value: '1000' },
      { op: 'set', path: [...ETH1, 'duplex'], value: 'full' },
      { op: 'set', path: [...ETH1, 'ring-buffer', 'rx'], value: '1024' },
      { op: 'set', path: [...ETH1, 'offload', 'gro'] },
      { op: 'set', path: [...ETH1, 'interrupt-coalescing', 'rx-usecs'], value: '8' },
    ])
    expect(within(card('eth1')).getByText(/VRF red · 1 Gbit\/s fixed · MTU 1400/)).toBeInTheDocument()
  })

  it('says if the speed of the card cannot be fixed, and works without an answer', async () => {
    const answer = { driver: 'virtio_net', autoNegotiation: false, modes: [], ringRxMax: 0, ringTxMax: 0, offloads: null }
    server.use(http.get('/api/interfaces/:name/card', () => HttpResponse.json(answer)))
    await open('Edit Ethernet port eth1')
    await group('Speed and flow control')
    expect(await screen.findByRole('button', { name: /VyOS can't fix the speed of this card \(virtio_net\)/ })).toBeInTheDocument()
    await group('Ring buffers')
    await fill(field('Outgoing packets'), '512')
    expect(screen.getByText(/no ring buffers that can be changed/)).toBeInTheDocument()
    await fill(field('Outgoing packets'), '')
    await click('Cancel')

    server.use(http.get('/api/interfaces/:name/card', () => HttpResponse.json({ error: 'failed' }, { status: 502 })))
    await click('Edit Ethernet port eth10')
    await group('Speed and flow control')
    expect(within(choice('Speed')).getByRole('option', { name: '100 Gbit/s' })).toBeInTheDocument()
  })
})

describe('VLANs', () => {
  it('adds one with all options in one go', async () => {
    await open('Add VLAN to eth1')
    await waitFor(() => expect(field('VLAN ID')).toHaveFocus())
    await fill(field('VLAN ID'), '30')
    await fill(field('Description'), 'Cameras')
    await fill(choice('Addresses'), '198.51.100.1/24')
    await click('Queue changes')

    expect(queuedOps()).toEqual([
      { op: 'set', path: [...ETH1, 'vif', '30', 'description'], value: 'Cameras' },
      { op: 'set', path: [...ETH1, 'vif', '30', 'address'], value: '198.51.100.1/24', additive: true },
    ])
    expect(within(card('eth1')).getByRole('cell', { name: '30 New' })).toBeInTheDocument()
  })

  it('has priorities, and cannot be copied to itself', async () => {
    await open('Edit VLAN 20 of eth1')
    await click('VLAN priorities (QoS)')
    await fill(field('Incoming'), '1')
    expect(screen.getByText(/enter pairs like 0:1 1:6/i)).toBeInTheDocument()
    await fill(field('Incoming'), '0:1 1:6')
    await click('Copy or redirect traffic')
    await fill(choice('Copy outgoing traffic to'), 'eth1.20')
    expect(screen.getByText('Choose another interface than this one.')).toBeInTheDocument()
    await fill(choice('Copy outgoing traffic to'), '')
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'set', path: [...ETH1, 'vif', '20', 'ingress-qos'], value: '0:1 1:6' }])
  })

  it('adds one with only an ID', async () => {
    await open('Add VLAN to eth0')
    await fill(field('VLAN ID'), '0')
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'set', path: ['interfaces', 'ethernet', 'eth0', 'vif', '0'] }])
  })

  it.each([
    ['', 'Enter a number from 0 to 4094.'],
    ['4095', 'Enter a number from 0 to 4094.'],
    ['20', 'VLAN 20 already exists. Enter another one.'],
  ])('rejects the ID "%s"', async (id, error) => {
    await open('Add VLAN to eth1')
    if (id) await fill(field('VLAN ID'), id)
    await click('Queue changes')
    expect(screen.getByText(error)).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
  })

  it('adds a VLAN in a VLAN, and warns before the outer one is deleted', async () => {
    await open('Add VLAN to eth1')
    await fill(field('VLAN ID'), '200')
    await click('VLAN in a VLAN (QinQ)')
    await userEvent.selectOptions(choice('Kind'), 'Inner VLAN')
    expect(screen.queryByText('VLAN priorities (QoS)')).not.toBeInTheDocument()
    await click('Queue changes')
    expect(screen.getByText(/Enter the number of the outer VLAN/)).toBeInTheDocument()
    await fill(choice('Outer VLAN'), '20')
    expect(screen.getByText('VLAN 20 is a normal one, without others inside.')).toBeInTheDocument()
    await fill(choice('Outer VLAN'), '300')
    await fill(choice('Addresses'), '198.51.100.1/24')
    await click('Queue changes')

    const outer = [...ETH1, 'vif-s', '300']
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...outer, 'vif-c', '200', 'address'], value: '198.51.100.1/24', additive: true },
    ])
    expect(within(card('eth1')).getByRole('cell', { name: '300 Outer VLAN New' })).toBeInTheDocument()
    expect(within(card('eth1')).getByRole('cell', { name: '300.200 New' })).toBeInTheDocument()

    await click('Edit VLAN 300 of eth1')
    await userEvent.selectOptions(choice('Tag of the outer VLAN'), '802.1q')
    await click('Queue changes')
    expect(queuedOps().at(-1)).toEqual({ op: 'set', path: [...outer, 'protocol'], value: '802.1q' })

    await click('Delete VLAN 300 of eth1')
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('Also deletes what is inside: VLAN 300.200.')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))
    expect(queuedOps()).toEqual([])
  })

  it('edits an inner VLAN, and knows its number', async () => {
    const vlans = { '300': { 'vif-c': { '200': { description: 'Site B' } } } }
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: { ethernet: { eth1: { 'vif-s': vlans } } } })))
    await open('Edit VLAN 300.200 of eth1')
    expect(field('VLAN ID')).toHaveValue('300.200')
    expect(screen.queryByText('VLAN in a VLAN (QinQ)')).not.toBeInTheDocument()
    await fill(field('MTU'), '1400')
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'set', path: [...ETH1, 'vif-s', '300', 'vif-c', '200', 'mtu'], value: '1400' }])

    await click('Add VLAN to eth1')
    await fill(field('VLAN ID'), '300')
    expect(screen.getByText('VLAN 300 already exists. Enter another one.')).toBeInTheDocument()
  })

  it('changes and deletes one', async () => {
    await open('Edit VLAN 100 of eth1')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Disabled' }))
    await click('Queue changes')
    await click('Delete VLAN 20 of eth1')
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('The router has a default route through eth1.20.')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))
    expect(queuedOps()).toEqual([
      { op: 'delete', path: [...ETH1, 'vif', '100', 'disable'] },
      { op: 'delete', path: [...ETH1, 'vif', '20'] },
    ])
  })

  it('asks before the one that the browser uses is deleted', async () => {
    loadPorts(live('eth1'), live('eth1.20', 'localhost'))
    await open('Delete VLAN 20 of eth1')
    expect(screen.getByRole('dialog')).toHaveTextContent(/connected to this app through eth1\.20/i)
    expect(queuedOps()).toEqual([])
  })
})

describe('EthernetPage on a router without some options', () => {
  it('leaves out their fields, and groups without any', async () => {
    routerHas(
      ['mtu', 'description', 'offload gro', 'offload lro', 'speed', 'duplex', 'ip adjust-mss', 'vif * ipv6 adjust-mss'].map(
        (option) => `interfaces ethernet * ${option}`,
      ),
    )
    await open('Edit Ethernet port eth1')
    const drawer = within(screen.getByRole('dialog'))
    expect(field('MTU')).toBeInTheDocument()
    expect(drawer.queryByLabelText('VRF')).not.toBeInTheDocument()
    expect(drawer.queryByLabelText('Disabled')).not.toBeInTheDocument()
    for (const legend of ['Ring buffers', 'Interrupts (coalescing)', 'EVPN multihoming', 'IPv4 options']) {
      expect(drawer.queryByText(legend)).not.toBeInTheDocument()
    }
    await click('Offloading')
    expect(drawer.getAllByRole('checkbox').map((box) => (box as HTMLInputElement).labels?.[0].textContent)).toEqual([
      'Join received packets (GRO)',
      'Let the card join received packets (LRO)',
    ])
    await click('Packet size of TCP (MSS)')
    expect(choice('IPv4 MSS')).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'IPv6 MSS' })).not.toBeInTheDocument()

    // What is configured without a field stays.
    await fill(field('MTU'), '1300')
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'set', path: [...ETH1, 'mtu'], value: '1300' }])
  })

  it('goes by the options of VLANs for a VLAN', async () => {
    routerHas(['ip adjust-mss', 'vif * ipv6 adjust-mss'].map((option) => `interfaces ethernet * ${option}`))
    await open('Add VLAN to eth1')
    await click('Packet size of TCP (MSS)')
    expect(choice('IPv6 MSS')).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'IPv4 MSS' })).not.toBeInTheDocument()
  })
})

describe('disabling and enabling a VLAN', () => {
  const confirm = (action: string) => userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: action }))
  async function ready(name: string) {
    const button = await screen.findByRole('button', { name })
    await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled', 'true'))
    return button
  }

  beforeEach(() => {
    const interfaces = structuredClone(INTERFACES)
    Object.assign(interfaces.ethernet.eth1.vif, { '30': { address: 'dhcp', disable: {} } })
    Object.assign(interfaces.ethernet.eth1, {
      'vif-s': { '200': { 'vif-c': { '300': { description: 'Inner' } } } },
    })
    server.use(
      http.get('/api/config/tree', ({ request }) =>
        HttpResponse.json({ data: new URL(request.url).searchParams.get('path') === 'vrf' ? VRFS : interfaces }),
      ),
    )
  })

  it('queues the option at the node of the VLAN, also of one inside another', async () => {
    renderWithProviders(<EthernetPage />)
    await userEvent.click(await ready('Disable VLAN 200.300 of eth1'))
    await click('Enable VLAN 100 of eth1')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...ETH1, 'vif-s', '200', 'vif-c', '300', 'disable'] },
      { op: 'delete', path: [...ETH1, 'vif', '100', 'disable'] },
    ])
  })

  it('asks before the VLAN is disabled that brings the default route', async () => {
    renderWithProviders(<EthernetPage />)
    await userEvent.click(await ready('Disable VLAN 20 of eth1'))
    expect(screen.getByRole('dialog')).toHaveTextContent('The router has a default route through eth1.20.')
    expect(queuedOps()).toEqual([])
    await confirm('Disable')
    expect(queuedOps()).toEqual([{ op: 'set', path: [...ETH1, 'vif', '20', 'disable'] }])
  })

  it('warns in the form as the button does, for the VLAN and for the port below it', async () => {
    await open('Edit VLAN 20 of eth1')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Disabled' }))
    expect(screen.getByText(/The router has a default route through eth1\.20\./)).toBeInTheDocument()
    await click('Cancel')
    await click('Discard')
    await click('Edit Ethernet port eth1')
    expect(screen.queryByText(/default route through eth1\.20/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Disabled' }))
    expect(screen.getByText(/default route through eth1\.20, which runs over this interface/)).toBeInTheDocument()
  })

  it('does not ask again to enable what was only disabled in the queue', async () => {
    renderWithProviders(<EthernetPage />)
    await userEvent.click(await ready('Disable VLAN 20 of eth1'))
    await confirm('Disable')
    await click('Enable VLAN 20 of eth1')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('asks before the VLAN is enabled that gets an address with DHCP', async () => {
    renderWithProviders(<EthernetPage />)
    await userEvent.click(await ready('Enable VLAN 30 of eth1'))
    expect(screen.getByRole('dialog')).toHaveTextContent('This can change the default route of the router.')
    expect(queuedOps()).toEqual([])
    await confirm('Enable')
    expect(queuedOps()).toEqual([{ op: 'delete', path: [...ETH1, 'vif', '30', 'disable'] }])
  })
})

describe('what the card makes of the entered values', () => {
  const group = (name: string) => userEvent.click(screen.getByRole('button', { name }))
  const card = (answer: object) => server.use(http.get('/api/interfaces/:name/card', () => HttpResponse.json(answer)))
  const CARD = { driver: 'e1000', autoNegotiation: true, modes: ['100/full', '1000/full'], ringRxMax: 4096, ringTxMax: 4096, offloads: null }

  function withConfig(eth1: object) {
    const interfaces = structuredClone(INTERFACES)
    Object.assign(interfaces.ethernet.eth1, eth1)
    server.use(
      http.get('/api/config/tree', ({ request }) =>
        HttpResponse.json({ data: new URL(request.url).searchParams.get('path') === 'vrf' ? VRFS : interfaces }),
      ),
    )
  }

  it('says what the speed is now only while none is fixed', async () => {
    withConfig({ speed: '100', duplex: 'full' })
    card({ ...CARD, speedMbps: 1000, duplex: 'full' })
    await open('Edit Ethernet port eth1')
    expect(await within(choice('Speed')).findByRole('option', { name: 'Automatic' })).toBeInTheDocument()
    expect(choice('Speed')).toHaveValue('100/full')
  })

  it('says if there is no link', async () => {
    card({ ...CARD, speedMbps: 0 })
    await open('Edit Ethernet port eth1')
    await group('Speed and flow control')
    expect(await within(choice('Speed')).findByRole('option', { name: 'Automatic (no link at the moment)' })).toBeInTheDocument()
  })

  it('says that a fixed speed has no effect if the card cannot fix one', async () => {
    withConfig({ speed: '100', duplex: 'full' })
    card({ ...CARD, modes: [] })
    await open('Edit Ethernet port eth1')
    expect(await screen.findByText(/the speed that you set has no effect/)).toBeInTheDocument()
  })

  it('says that a removed ring buffer size stays until a restart', async () => {
    withConfig({ 'ring-buffer': { rx: '1024' } })
    card(CARD)
    await open('Edit Ethernet port eth1')
    expect(screen.queryByText(/the size stays until the router restarts/)).not.toBeInTheDocument()
    await fill(field('Incoming packets'), '')
    expect(screen.getByText(/the size stays until the router restarts/)).toBeInTheDocument()
    await fill(field('Incoming packets'), '2048')
    expect(screen.queryByText(/the size stays until the router restarts/)).not.toBeInTheDocument()
  })

  it('says that a redirect to another port cuts off the port, and not to an input interface', async () => {
    await open('Edit Ethernet port eth1')
    await group('Copy or redirect traffic')
    expect(screen.queryByText(/is cut off/)).not.toBeInTheDocument()
    await fill(screen.getByRole('combobox', { name: 'Redirect incoming traffic to' }), 'eth7')
    expect(screen.getByText(/Everything that comes in through eth1 leaves through eth7.*is cut off/)).toBeInTheDocument()
    await fill(screen.getByRole('combobox', { name: 'Redirect incoming traffic to' }), 'ifb0')
    expect(screen.queryByText(/is cut off/)).not.toBeInTheDocument()
  })
})
