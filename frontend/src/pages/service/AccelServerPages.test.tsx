import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import {
  cells,
  check,
  choice,
  click,
  entry,
  field,
  loadVpn,
  openDrawer,
  queuedOps,
  queueDrawer,
  resetQueue,
  storedQueue,
} from '../vpn/vpnTestUtils'
import { openGroups } from '../../test/olderRouter'
import IpoeServerPage from './IpoeServerPage'
import PppoeServerPage from './PppoeServerPage'

const MAC = '02:00:00:00:00:01'
const OTHER = '02:00:00:00:00:02'
const pppoe = (...rest: string[]) => ['service', 'pppoe-server', ...rest]
const ipoe = (...rest: string[]) => ['service', 'ipoe-server', ...rest]

const SERVICE = {
  'pppoe-server': {
    'gateway-address': '100.64.0.1',
    'default-pool': 'customers',
    'client-ip-pool': { customers: { range: '100.64.0.0/24' } },
    interface: { eth1: { vlan: '100-199' } },
    authentication: { 'local-users': { username: { alice: { password: '••••' } } } },
  },
  'ipoe-server': {
    interface: { eth1: { 'client-subnet': '100.64.1.0/24' }, eth2: { vlan: ['10', '11'] } },
    authentication: { interface: { eth1: { mac: { [MAC]: {} } }, eth2: { mac: { [OTHER]: { vlan: '10' } } } } },
  },
}

const loadService = (service: unknown) => loadVpn({}, { service })

beforeEach(() => {
  resetQueue()
  loadService(SERVICE)
  server.use(
    http.get('/api/vpn/users/:server', ({ params }) =>
      HttpResponse.json({
        running: true,
        users: [
          {
            name: params.server === 'ipoe' ? 'eth1' : 'alice',
            address: '100.64.0.9',
            remoteAddress: MAC,
            connectedFor: '00:01:01',
            received: params.server === 'ipoe' ? '' : '1 B',
            sent: params.server === 'ipoe' ? '' : '2 B',
          },
        ],
      }),
    ),
  )
})

describe('PPPoE server', () => {
  it('is switched on with an interface, a user and addresses', async () => {
    loadService({})
    renderWithProviders(<PppoeServerPage />)
    await openDrawer('Switch on PPPoE server')
    await queueDrawer()
    for (const error of ['Enter an interface.', 'Enter a name.', 'Enter a password.', 'Enter at least one network or range.']) {
      expect(screen.getByText(error)).toBeInTheDocument()
    }
    await fill(choice('Interface'), 'eth1')
    await fill(field('First user'), 'alice')
    await fill(screen.getByLabelText(/^Password/), 'user-secret')
    await fill(field('Gateway address'), '100.64.0.1')
    await userEvent.type(choice('Addresses for clients'), '100.64.0.0/24{Enter}')
    await queueDrawer()
    expect(queuedOps()).toEqual([
      { op: 'set', path: pppoe('interface', 'eth1') },
      { op: 'set', path: pppoe('gateway-address'), value: '100.64.0.1' },
      { op: 'set', path: pppoe('default-pool'), value: 'clients' },
      { op: 'set', path: pppoe('authentication', 'local-users', 'username', 'alice', 'password'), value: 'user-secret' },
      { op: 'set', path: pppoe('client-ip-pool', 'clients', 'range'), value: '100.64.0.0/24', additive: true },
    ])
    expect(storedQueue()).not.toContain('user-secret')
    expect(cells('Interfaces')).toEqual([['eth1New', '']])
    expect(screen.queryByText(/vyos will reject/i)).not.toBeInTheDocument()
  })

  it('shows and changes interfaces', async () => {
    renderWithProviders(<PppoeServerPage />)
    await openDrawer('Edit PPPoE server interface eth1')
    expect(screen.queryByRole('textbox', { name: 'Network for the devices' })).not.toBeInTheDocument()
    await check('Create missing VLAN interfaces')
    await check('Also listen without a VLAN')
    await userEvent.type(choice('VLANs'), '4095{Enter}')
    expect(screen.getByText(/^4095: Enter a number from 1 to 4094/)).toBeInTheDocument()
    await click('Remove 4095')
    await queueDrawer()
    expect(queuedOps()).toEqual([
      { op: 'set', path: pppoe('interface', 'eth1', 'vlan-mon') },
      { op: 'set', path: pppoe('interface', 'eth1', 'combined') },
    ])
    expect(cells('Interfaces')).toEqual([['eth1Changed', '100-199 and without a VLAN']])
    await click('Delete PPPoE server interface eth1')
    await click('Delete')
    expect(screen.getByText('Add an interface.')).toBeInTheDocument()
  })

  it('warns that VyOS creates VLANs only for one of both servers', async () => {
    const warning = /only creates missing vlan interfaces for the one that started last/i
    const creating = { ...SERVICE['pppoe-server'], interface: { eth1: { vlan: '1-9', 'vlan-mon': {} } } }
    loadService({ 'pppoe-server': creating })
    const { unmount } = renderWithProviders(<PppoeServerPage />)
    await screen.findByRole('region', { name: 'Interfaces' })
    expect(screen.queryByText(warning)).not.toBeInTheDocument()
    unmount()

    loadService({ ...SERVICE, 'pppoe-server': creating })
    renderWithProviders(<IpoeServerPage />)
    expect(await screen.findByText(warning)).toBeInTheDocument()
  })

  it('changes how clients find the server', async () => {
    renderWithProviders(<PppoeServerPage />)
    await screen.findByRole('group', { name: 'How clients find the server' })
    await userEvent.type(choice('Service names'), 'home{Enter}')
    await userEvent.selectOptions(choice('Same user twice'), 'deny')
    await click('Add delay')
    await fill(entry('delay 1').getByRole('combobox', { name: 'Wait (milliseconds)' }), 'disable')
    await click('Queue changes')
    expect(screen.getByText('disable needs a number of sessions.')).toBeInTheDocument()
    await fill(entry('delay 1').getByRole('textbox', { name: 'From this many sessions' }), '90')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: pppoe('service-name'), value: 'home', additive: true },
      { op: 'set', path: pppoe('session-control'), value: 'deny' },
      { op: 'set', path: pppoe('pado-delay', 'disable', 'sessions'), value: '90' },
    ])
  })

  it('warns when nobody is checked, and that this lasts until a restart', async () => {
    loadService({ 'pppoe-server': { ...SERVICE['pppoe-server'], authentication: { 'any-login': {} } } })
    renderWithProviders(<PppoeServerPage />)
    expect(await screen.findByText(/nobody is checked/i)).toBeInTheDocument()
    expect(screen.queryByText(/vyos will reject/i)).not.toBeInTheDocument()
    await check('Accept every user name and password')
    await click('Queue changes')
    expect(screen.getByText(/still accepts every password after this commit/i)).toBeInTheDocument()
    expect(screen.getByText('Add a user, or choose another authentication.')).toBeInTheDocument()
  })

  it('warns about the password of pap only while it is allowed', async () => {
    renderWithProviders(<PppoeServerPage />)
    await screen.findByRole('region', { name: 'Users' })
    expect(screen.getByText('pap sends the password as plain text.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'mschap-v2' }))
    expect(screen.queryByText('pap sends the password as plain text.')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'pap' }))
    expect(screen.getByText('pap sends the password as plain text.')).toBeInTheDocument()
  })

  const usersAndRadius = () =>
    loadService({
      'pppoe-server': {
        ...SERVICE['pppoe-server'],
        authentication: {
          'local-users': { username: { alice: { password: '••••' }, bob: { password: '••••', disable: {} } } },
          radius: { server: { '192.0.2.9': { key: '••••' }, '192.0.2.10': { key: '••••', disable: {} } } },
        },
      },
    })
  const version = (text: string) =>
    server.use(http.get('/api/system/info', () => HttpResponse.json({ hostname: 'r', version: text, loginBanner: '' })))

  it('asks before a RADIUS server is disabled, enabled or deleted, from 2026.11', async () => {
    usersAndRadius()
    version('2026.11.28-0014-rolling')
    renderWithProviders(<PppoeServerPage />)
    const restart = /A change of interfaces, pools or RADIUS restarts the PPPoE server and cuts everyone off/
    await screen.findByRole('button', { name: 'Disable PPPoE server RADIUS server 192.0.2.9' })
    await waitFor(() => expect(screen.getByText(restart)).toBeInTheDocument())
    for (const action of ['Disable', 'Delete']) {
      await click(`${action} PPPoE server RADIUS server 192.0.2.9`)
      expect(screen.getByRole('dialog', { name: `${action} PPPoE server RADIUS server 192.0.2.9?` })).toHaveTextContent(restart)
      await click('Cancel')
    }
    await click('Enable PPPoE server RADIUS server 192.0.2.10')
    expect(screen.getByRole('dialog', { name: 'Enable PPPoE server RADIUS server 192.0.2.10?' })).toHaveTextContent(restart)
    await click('Enable')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: pppoe('authentication', 'radius', 'server', '192.0.2.10', 'disable') },
    ])
  })

  it('does not ask before a RADIUS server is changed before 2026.11, or a user at all', async () => {
    usersAndRadius()
    version('2026.03.01-0014-rolling')
    renderWithProviders(<PppoeServerPage />)
    const users = pppoe('authentication', 'local-users', 'username')
    const radius = pppoe('authentication', 'radius', 'server')
    await screen.findByRole('button', { name: 'Disable PPPoE server RADIUS server 192.0.2.9' })
    await waitFor(() => expect(screen.getByText(/the CoA address of RADIUS restarts/)).toBeInTheDocument())
    await click('Disable PPPoE server RADIUS server 192.0.2.9')
    await click('Disable PPPoE server user alice')
    await click('Enable PPPoE server user bob')
    await click('Delete PPPoE server user alice')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...radius, '192.0.2.9', 'disable'] },
      { op: 'set', path: [...users, 'alice', 'disable'] },
      { op: 'delete', path: [...users, 'bob', 'disable'] },
      { op: 'delete', path: [...users, 'alice'] },
    ])
    // With a RADIUS server or a user, the page still says that users need no restart.
    expect(screen.getByText(/Users and RADIUS servers can change without it/)).toBeInTheDocument()
  })

  it('asks before it deletes what restarts the server', async () => {
    renderWithProviders(<PppoeServerPage />)
    const restart = /restarts the PPPoE server and cuts everyone off/
    await screen.findByRole('button', { name: 'Delete PPPoE server user alice' })
    for (const target of ['IPv4 pool customers', 'interface eth1']) {
      await click(`Delete PPPoE server ${target}`)
      expect(screen.getByRole('dialog', { name: `Delete PPPoE server ${target}?` })).toHaveTextContent(restart)
      await click('Cancel')
    }
    expect(queuedOps()).toEqual([])
    await click('Delete PPPoE server interface eth1')
    await click('Delete')
    expect(queuedOps()).toEqual([{ op: 'delete', path: pppoe('interface', 'eth1') }])
  })

  it('says that IPv6 and scripts need a restart, while they are changed', async () => {
    renderWithProviders(<PppoeServerPage />)
    const warning = /IPv6 and scripts only start to work after a restart/
    await screen.findByRole('region', { name: 'Settings' })
    expect(screen.queryByText(warning)).not.toBeInTheDocument()
    await click('Scripts')
    await fill(field('After a session started'), '/config/scripts/up.sh')
    expect(screen.getByText(warning)).toBeInTheDocument()
    await fill(field('After a session started'), '')
    expect(screen.queryByText(warning)).not.toBeInTheDocument()
  })

  it.each([
    ['2026.03.01-0014-rolling', /IPv6 and scripts only start to work after a restart/],
    ['2026.11.28-0014-rolling', /This change restarts the PPPoE server and cuts everyone off/],
  ])('says what the ID of a client does to the server on %s', async (text, warning) => {
    version(text)
    renderWithProviders(<PppoeServerPage />)
    await screen.findByRole('region', { name: 'Settings' })
    await openGroups()
    await waitFor(() => expect(choice('Of a client')).toBeInTheDocument())
    await fill(choice('Of a client'), 'ipv4-addr')
    expect(screen.getByText(warning)).toBeInTheDocument()
    await fill(choice('Of a client'), '')
    expect(screen.queryByText(warning)).not.toBeInTheDocument()
  })

  it('says that the address of RADIUS for changes restarts the server', async () => {
    renderWithProviders(<PppoeServerPage />)
    await screen.findByRole('region', { name: 'Settings' })
    await openGroups()
    await fill(field('Listen on address'), '192.0.2.1')
    expect(screen.getByText(/This change restarts the PPPoE server and cuts everyone off/)).toBeInTheDocument()
  })

  it('shows who is connected and says what a change does to them', async () => {
    renderWithProviders(<PppoeServerPage />)
    expect(await screen.findByText(/restarts the PPPoE server and cuts everyone off/)).toBeInTheDocument()
    const panel = within(await screen.findByRole('region', { name: 'Connected users' }))
    await panel.findByText(MAC)
    expect(panel.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      'Name▲',
      'Address',
      'MAC address',
      'Connected for',
      'Traffic',
    ])
  })
})

describe('IPoE server', () => {
  const macs = (name: string, ...rest: string[]) => ipoe('authentication', 'interface', name, ...rest)

  it('is switched on with an interface, a device and a network', async () => {
    loadService({})
    renderWithProviders(<IpoeServerPage />)
    await openDrawer('Switch on IPoE server')
    await queueDrawer()
    for (const error of ['Enter an interface.', 'Enter a MAC address.', 'Enter a network.']) {
      expect(screen.getByText(error)).toBeInTheDocument()
    }
    await fill(choice('Interface'), 'eth1')
    await fill(field('MAC address of the first device'), MAC)
    await fill(field('Network for the devices'), '100.64.1.0/24')
    await queueDrawer()
    expect(queuedOps()).toEqual([
      { op: 'set', path: ipoe('interface', 'eth1', 'client-subnet'), value: '100.64.1.0/24' },
      { op: 'set', path: macs('eth1', 'mac', MAC) },
    ])
    expect(cells('Devices')).toEqual([[`${MAC}New`, 'eth1', 'any free one', '']])
    expect(screen.queryByText(/vyos will reject/i)).not.toBeInTheDocument()
  })

  it('asks before it deletes a device, because that restarts the server', async () => {
    renderWithProviders(<IpoeServerPage />)
    await screen.findByRole('button', { name: `Delete IPoE server device ${MAC} on eth1` })
    await click(`Delete IPoE server device ${MAC} on eth1`)
    expect(screen.getByRole('dialog')).toHaveTextContent('Every change on this page restarts the IPoE server')
    expect(queuedOps()).toEqual([])
    await click('Delete')
    expect(queuedOps()).toHaveLength(1)
    // Taking it back needs no question.
    await click(`Restore IPoE server device ${MAC} on eth1`)
    expect(queuedOps()).toEqual([])
  })

  it('needs no device without authentication', async () => {
    loadService({})
    renderWithProviders(<IpoeServerPage />)
    await openDrawer('Switch on IPoE server')
    await userEvent.selectOptions(choice('Method'), 'noauth')
    expect(screen.getByText(/every device that is plugged in/i)).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: /first device/ })).not.toBeInTheDocument()
  })

  it('has no users and no PPP options', async () => {
    renderWithProviders(<IpoeServerPage />)
    await screen.findByRole('region', { name: 'Devices' })
    expect(cells('Interfaces')).toEqual([
      ['eth1', '', '100.64.1.0/24'],
      ['eth2', '10, 11', 'the pools'],
    ])
    expect(screen.queryByRole('region', { name: 'Users' })).not.toBeInTheDocument()
    expect(screen.queryByText('Allowed protocols')).not.toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'MTU' })).not.toBeInTheDocument()
    await click('Other options')
    expect(screen.queryByRole('combobox', { name: 'MPPE encryption' })).not.toBeInTheDocument()
    expect(choice('Log level')).toBeInTheDocument()
  })

  it('adds, changes and deletes devices', async () => {
    renderWithProviders(<IpoeServerPage />)
    await openDrawer('Add device')
    await fill(field('MAC address'), MAC)
    await userEvent.selectOptions(choice('Interface'), 'eth1')
    expect(screen.getByText(`eth1 ${MAC} already exists. Enter another one.`)).toBeInTheDocument()
    await userEvent.selectOptions(choice('Interface'), 'eth2')
    await fill(field('VLAN'), '10')
    await queueDrawer()
    expect(screen.getByText(/^eth2\.10 has several devices/)).toBeInTheDocument()

    await openDrawer(`Edit IPoE server device ${OTHER} on eth2`)
    expect(field('MAC address')).toHaveAttribute('readonly')
    await fill(field('VLAN'), '11')
    await queueDrawer()
    expect(screen.queryByText(/several devices/)).not.toBeInTheDocument()

    // The interface goes with its last device, and comes back with it.
    const target = `IPoE server device ${MAC} on eth1`
    await userEvent.click(screen.getByRole('button', { name: `Delete ${target}` }))
    await click('Delete')
    expect(queuedOps()).toEqual([
      { op: 'set', path: macs('eth2', 'mac', MAC, 'vlan'), value: '10' },
      { op: 'set', path: macs('eth2', 'mac', OTHER, 'vlan'), value: '11' },
      { op: 'delete', path: macs('eth1') },
    ])
    await userEvent.click(screen.getByRole('button', { name: `Restore ${target}` }))
    expect(queuedOps()).toHaveLength(2)
  })

  describe('with several devices on an interface', () => {
    const THIRD = '02:00:00:00:00:03'
    const button = async (action: string, mac: string) => {
      await click(`${action} IPoE server device ${mac} on eth2`)
      // A device that is on the router asks first.
      if (action === 'Delete' && screen.queryByRole('dialog')) await click('Delete')
    }
    const deleted = () =>
      [MAC, OTHER, THIRD].filter((mac) =>
        screen.queryByRole('button', { name: `Restore IPoE server device ${mac} on eth2` }),
      )

    async function open(...addresses: string[]) {
      const eth2 = { mac: Object.fromEntries(addresses.map((mac) => [mac, {}])) }
      loadService({ 'ipoe-server': { interface: { eth2: {} }, authentication: { interface: { eth2 } } } })
      renderWithProviders(<IpoeServerPage />)
      await screen.findByRole('region', { name: 'Devices' })
    }

    it.each([
      [MAC, OTHER, THIRD],
      [MAC, THIRD, OTHER],
      [OTHER, MAC, THIRD],
      [OTHER, THIRD, MAC],
      [THIRD, MAC, OTHER],
      [THIRD, OTHER, MAC],
    ])('restores only the chosen one: %s, %s, %s', async (first, second, third) => {
      await open(MAC, OTHER, THIRD)
      for (const mac of [MAC, OTHER, THIRD]) await button('Delete', mac)
      expect(queuedOps().at(-1)).toEqual({ op: 'delete', path: macs('eth2') })
      await button('Restore', first)
      expect(deleted()).toEqual([MAC, OTHER, THIRD].filter((mac) => mac !== first))
      expect(queuedOps()).not.toContainEqual({ op: 'delete', path: macs('eth2') })
      await button('Restore', second)
      expect(deleted()).toEqual([third])
      await button('Restore', third)
      expect(queuedOps()).toEqual([])
    })

    it('restores only one of an interface that was deleted as a whole', async () => {
      usePendingChangesStore.getState().add({ op: { op: 'delete', path: macs('eth2') }, label: '' })
      await open(MAC, OTHER)
      expect(deleted()).toEqual([MAC, OTHER])
      await button('Restore', MAC)
      expect(queuedOps()).toEqual([{ op: 'delete', path: macs('eth2', 'mac', OTHER) }])
    })

    it('keeps the others deleted when a new one is dropped', async () => {
      await open(OTHER)
      await openDrawer('Add device')
      await fill(field('MAC address'), MAC)
      await queueDrawer()
      await button('Delete', OTHER)
      await button('Delete', MAC)
      expect(deleted()).toEqual([OTHER])
      expect(queuedOps().at(-1)).toEqual({ op: 'delete', path: macs('eth2') })
      await button('Restore', OTHER)
      expect(queuedOps()).toEqual([])
    })
  })

  it('keeps a network and VLANs apart, and needs an own address for another DHCP server', async () => {
    renderWithProviders(<IpoeServerPage />)
    await openDrawer('Edit IPoE server interface eth1')
    await userEvent.type(choice('VLANs'), '100{Enter}')
    expect(screen.getByText(/^Not together with VLANs/)).toBeInTheDocument()
    await fill(field('Network for the devices'), '')
    await click('Another DHCP server and RADIUS')
    await fill(field('Ask DHCP server'), '192.0.2.4')
    expect(screen.getByText('Enter an address of this router.')).toBeInTheDocument()
    await fill(field('Own address for it'), '100.64.1.1')
    await queueDrawer()
    expect(queuedOps()).toEqual([
      { op: 'set', path: ipoe('interface', 'eth1', 'vlan'), value: '100', additive: true },
      { op: 'delete', path: ipoe('interface', 'eth1', 'client-subnet') },
      { op: 'set', path: ipoe('interface', 'eth1', 'external-dhcp', 'dhcp-relay'), value: '192.0.2.4' },
      { op: 'set', path: ipoe('interface', 'eth1', 'external-dhcp', 'giaddr'), value: '100.64.1.1' },
    ])
  })

  it('takes gateway addresses with their prefix length', async () => {
    renderWithProviders(<IpoeServerPage />)
    await screen.findByRole('region', { name: 'Settings' })
    await userEvent.type(choice('Gateway addresses'), '100.64.1.1{Enter}')
    expect(screen.getByText(/^100\.64\.1\.1: Enter an address with its prefix length/)).toBeInTheDocument()
    await click('Remove 100.64.1.1')
    await userEvent.type(choice('Gateway addresses'), '100.64.1.1/24{Enter}')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: ipoe('gateway-address'), value: '100.64.1.1/24', additive: true },
    ])
  })
})
