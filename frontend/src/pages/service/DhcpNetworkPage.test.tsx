import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { loadClient } from '../../test/client'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import DhcpNetworkPage from './DhcpNetworkPage'

const SERVICE = {
  'dhcp-server': {
    'shared-network-name': {
      LAN: {
        subnet: {
          '192.0.2.0/24': {
            'subnet-id': '7',
            range: { 0: { start: '192.0.2.100', stop: '192.0.2.199' } },
            'static-mapping': { printer: { mac: '02:00:00:00:00:01', 'ip-address': '192.0.2.10' } },
          },
        },
      },
      GUESTS: { subnet: { '198.51.100.0/24': { 'subnet-id': '9' } } },
    },
  },
}
const LAN = ['service', 'dhcp-server', 'shared-network-name', 'LAN']
const SUBNET = [...LAN, 'subnet', '192.0.2.0/24']

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const row = (name: RegExp) => screen.getByRole('row', { name })
const drawer = () => within(screen.getByRole('dialog'))
const queueDrawer = () => userEvent.click(drawer().getByRole('button', { name: 'Queue changes' }))
const load = (data: unknown) => server.use(http.get('/api/config/tree', () => HttpResponse.json({ data })))

/** A text field of an entry in a list. */
const entryField = (entry: string, name: string) =>
  within(screen.getByRole('group', { name: entry })).getByRole('textbox', { name })

beforeEach(() => {
  loadClient('203.0.113.5')
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load(SERVICE)
})

async function open(name = 'LAN') {
  renderWithProviders(
    <Routes>
      <Route path="/service/dhcp-server/networks" element="The list" />
      <Route path="/service/dhcp-server/networks/:name" element={<DhcpNetworkPage />} />
    </Routes>,
    { route: `/service/dhcp-server/networks/${name}` },
  )
  await screen.findByRole('link', { name: 'Networks' })
}

describe('DhcpNetworkPage', () => {
  it('asks before it disables a subnet that serves the own device', async () => {
    loadClient('192.0.2.5')
    await open()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Disable subnet 192.0.2.0/24' })).not.toHaveAttribute('aria-disabled'))
    await click('Disable subnet 192.0.2.0/24')
    expect(screen.getByRole('dialog', { name: 'Disable subnet 192.0.2.0/24?' })).toHaveTextContent('Your own device (192.0.2.5)')
    expect(queuedOps()).toEqual([])
    await click('Disable')
    expect(queuedOps()).toEqual([{ op: 'set', path: [...SUBNET, 'disable'] }])
  })

  it('asks before it deletes what serves the own device', async () => {
    loadClient('192.0.2.5')
    await open()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete subnet 192.0.2.0/24' })).not.toHaveAttribute('aria-disabled'))
    await click('Delete subnet 192.0.2.0/24')
    expect(screen.getByRole('dialog', { name: 'Delete subnet 192.0.2.0/24?' })).toHaveTextContent('may get its address from here')
    await click('Cancel')
    await click('Delete network LAN')
    expect(screen.getByRole('dialog', { name: 'Delete network LAN?' })).toHaveTextContent('may get its address from here')
    expect(queuedOps()).toEqual([])
    await click('Delete')
    expect(queuedOps()).toEqual([{ op: 'delete', path: LAN }])
  })

  it('does not ask about a subnet or a network that is disabled on the router', async () => {
    loadClient('192.0.2.5')
    load({
      'dhcp-server': {
        'shared-network-name': { LAN: { disable: {}, subnet: SERVICE['dhcp-server']['shared-network-name'].LAN.subnet } },
      },
    })
    await open()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete subnet 192.0.2.0/24' })).not.toHaveAttribute('aria-disabled'))
    await click('Delete subnet 192.0.2.0/24')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await click('Delete network LAN')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(queuedOps()).toEqual([{ op: 'delete', path: SUBNET }, { op: 'delete', path: LAN }])
  })

  it('does not warn about the checkbox of a subnet in a network that is disabled on the router', async () => {
    loadClient('192.0.2.5')
    load({
      'dhcp-server': {
        'shared-network-name': { LAN: { disable: {}, subnet: SERVICE['dhcp-server']['shared-network-name'].LAN.subnet } },
      },
    })
    await open()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete subnet 192.0.2.0/24' })).not.toHaveAttribute('aria-disabled'))
    await click('Edit subnet 192.0.2.0/24')
    await userEvent.click(drawer().getByRole('checkbox', { name: 'Disable this subnet' }))
    expect(drawer().queryByText(/Your own device/)).not.toBeInTheDocument()
  })

  it('waits for the address of the own device before it deletes the network', async () => {
    server.use(http.get('/api/access-addresses', () => new Promise(() => {})))
    await open()
    expect(screen.getByRole('button', { name: 'Delete network LAN' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Delete subnet 192.0.2.0/24' })).toHaveAttribute('aria-disabled', 'true')
  })

  it('warns in red when a checkbox disables what serves the own device', async () => {
    loadClient('192.0.2.5')
    await open()
    const warning = /Your own device \(192.0.2.5\) may get its address from here/
    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete subnet 192.0.2.0/24' })).not.toHaveAttribute('aria-disabled'))
    expect(screen.queryByText(warning)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Disable this network' }))
    expect(screen.getByText(warning)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Disable this network' }))
    expect(screen.queryByText(warning)).not.toBeInTheDocument()

    await click('Edit subnet 192.0.2.0/24')
    await userEvent.click(drawer().getByRole('checkbox', { name: 'Disable this subnet' }))
    expect(drawer().getByText(warning)).toBeInTheDocument()
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<DhcpNetworkPage />)
    expect(await screen.findByText(/failed to load service configuration/i)).toBeInTheDocument()
  })

  it('lists the subnets and changes the network', async () => {
    await open()
    expect(row(/192.0.2.0\/24 7 192.0.2.100 - 192.0.2.199 86400 s printer/)).toBeInTheDocument()
    await fill(field('Default router'), '192.0.2.1')
    await fill(field('Domain'), 'lan.example.com')
    await userEvent.type(screen.getByRole('combobox', { name: 'Name servers' }), '192.0.2.1,')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Authoritative' }))
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...LAN, 'option', 'default-router'], value: '192.0.2.1' },
      { op: 'set', path: [...LAN, 'option', 'name-server'], value: '192.0.2.1', additive: true },
      { op: 'set', path: [...LAN, 'option', 'domain-name'], value: 'lan.example.com' },
      { op: 'set', path: [...LAN, 'authoritative'] },
    ])
  })

  it('sets options by what they are for, and warns about a lost default route', async () => {
    await open()
    await click('Static routes for the devices')
    await click('Add route')
    await fill(field('Network'), '10.0.0.0/8')
    await fill(field('Router'), '192.0.2.2')
    expect(screen.getByText(/lose their internet access/)).toBeInTheDocument()
    await fill(field('Default router'), '192.0.2.1')
    expect(screen.queryByText(/lose their internet access/)).not.toBeInTheDocument()
    await click('UniFi and other access points')
    await fill(field('UniFi controller'), '192.0.2.10')
    await fill(field('Description'), 'Office')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...LAN, 'option', 'default-router'], value: '192.0.2.1' },
      { op: 'set', path: [...LAN, 'option', 'vendor-option', 'ubiquiti', 'unifi-controller'], value: '192.0.2.10' },
      { op: 'set', path: [...LAN, 'description'], value: 'Office' },
      { op: 'set', path: [...LAN, 'option', 'static-route', '10.0.0.0/8', 'next-hop'], value: '192.0.2.2' },
    ])
  })

  it('has options of their own for a range and a reservation', async () => {
    await open()
    await click('Edit subnet 192.0.2.0/24')
    const range = within(screen.getByRole('group', { name: 'range 1' }))
    await userEvent.click(range.getByRole('button', { name: 'Settings for this range' }))
    await userEvent.click(range.getByRole('button', { name: 'Network boot (PXE)' }))
    // VyOS rejects it there.
    expect(range.queryByRole('textbox', { name: 'Boot file' })).not.toBeInTheDocument()
    await fill(range.getByRole('textbox', { name: 'Domain' }), 'range.example.com')
    const reservation = within(screen.getByRole('group', { name: 'reservation 1' }))
    await userEvent.click(reservation.getByRole('button', { name: 'Settings for this device' }))
    await fill(reservation.getByRole('textbox', { name: 'Default router' }), '192.0.2.2')
    await userEvent.click(reservation.getByRole('checkbox', { name: 'Disable this reservation' }))
    await queueDrawer()
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...SUBNET, 'range', '0', 'option', 'domain-name'], value: 'range.example.com' },
      { op: 'set', path: [...SUBNET, 'static-mapping', 'printer', 'option', 'default-router'], value: '192.0.2.2' },
      { op: 'set', path: [...SUBNET, 'static-mapping', 'printer', 'disable'] },
    ])
  })

  it('offers client classes and DNS updates only if the server has them', async () => {
    await open()
    await click('Edit subnet 192.0.2.0/24')
    expect(screen.queryByRole('combobox', { name: 'Only for the client class' })).not.toBeInTheDocument()
    expect(drawer().queryByRole('button', { name: 'DNS updates' })).not.toBeInTheDocument()
  })

  it('warns that excluded addresses take the client class from a range', async () => {
    const lan = SERVICE['dhcp-server']['shared-network-name'].LAN.subnet['192.0.2.0/24']
    load({
      'dhcp-server': {
        'client-class': { PHONES: { hostname: { value: 'x' } } },
        'dynamic-dns-update': {},
        'shared-network-name': { LAN: { subnet: { '192.0.2.0/24': { ...lan, exclude: '192.0.2.110' } } } },
      },
    })
    await open()
    await click('Edit subnet 192.0.2.0/24')
    const range = within(screen.getByRole('group', { name: 'range 1' }))
    await userEvent.selectOptions(range.getByRole('combobox', { name: 'Only for the client class' }), 'PHONES')
    expect(range.getByText(/VyOS ignores the client class/)).toBeInTheDocument()
    await userEvent.click(drawer().getByRole('button', { name: 'DNS updates' }))
    await userEvent.selectOptions(drawer().getByRole('combobox', { name: 'Send updates' }), 'disable')
    await queueDrawer()
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...SUBNET, 'dynamic-dns-update', 'send-updates'], value: 'disable' },
      { op: 'set', path: [...SUBNET, 'range', '0', 'client-class'], value: 'PHONES' },
    ])
  })

  it('disables a subnet from the list', async () => {
    await open()
    await click('Disable subnet 192.0.2.0/24')
    expect(queuedOps()).toEqual([{ op: 'set', path: [...SUBNET, 'disable'] }])
    expect(row(/192.0.2.0\/24 Disabled Changed/)).toBeInTheDocument()
  })

  // The second one used to get the number of the first until the commit.
  it('gives two new ranges their own numbers, also if the first is only queued', async () => {
    await open()
    await click('Edit subnet 192.0.2.0/24')
    await click('Add range')
    await fill(entryField('range 2', 'First address'), '192.0.2.20')
    await fill(entryField('range 2', 'Last address'), '192.0.2.29')
    await queueDrawer()
    await click('Edit subnet 192.0.2.0/24')
    await click('Add range')
    expect(entryField('range 3', 'Range name')).toHaveValue('2')
    await fill(entryField('range 3', 'First address'), '192.0.2.30')
    await fill(entryField('range 3', 'Last address'), '192.0.2.39')
    await queueDrawer()
    expect(queuedOps().map(({ path, value }) => [path.at(-2), path.at(-1), value])).toEqual([
      ['1', 'start', '192.0.2.20'],
      ['1', 'stop', '192.0.2.29'],
      ['2', 'start', '192.0.2.30'],
      ['2', 'stop', '192.0.2.39'],
    ])
  })

  it('checks ranges like VyOS', async () => {
    await open()
    await click('Edit subnet 192.0.2.0/24')
    await fill(field('Last address'), '192.0.2.1')
    expect(field('Last address')).toHaveAccessibleDescription("Can't be before the first address.")
    await fill(field('Last address'), '192.0.3.1')
    expect(field('Last address')).toHaveAccessibleDescription('Not in 192.0.2.0/24.')
    await fill(field('Last address'), '192.0.2.150')
    await click('Add range')
    await fill(entryField('range 2', 'First address'), '192.0.2.90')
    await fill(entryField('range 2', 'Last address'), '192.0.2.200')
    expect(entryField('range 2', 'Last address')).toHaveAccessibleDescription('Overlaps with range 0.')
  })

  it('checks and adds a reservation', async () => {
    await open()
    await click('Edit subnet 192.0.2.0/24')
    expect(entryField('reservation 1', 'Host name')).toHaveAttribute('readonly')
    await click('Add reservation')
    const added = (name: string) => entryField('reservation 2', name)
    await fill(added('Host name'), 'printer')
    expect(added('Host name')).toHaveAccessibleDescription('printer already exists. Enter another one.')
    await fill(added('Host name'), 'my_nas')
    expect(added('Host name')).toHaveAccessibleDescription('Use only letters, digits, dots and -.')
    await fill(added('Host name'), 'nas')
    await fill(added('Address'), '192.0.2.10')
    expect(added('Address')).toHaveAccessibleDescription('Already used by printer.')
    await fill(added('Address'), '192.0.2.150')
    expect(screen.getByText(/another device may already use it/)).toBeInTheDocument()
    await queueDrawer()
    expect(added('MAC address')).toHaveAccessibleDescription('Enter a MAC address or a DUID.')
    await fill(added('MAC address'), '02:00:00:00:00:01')
    expect(added('MAC address')).toHaveAccessibleDescription('Already used by printer.')
    await fill(added('MAC address'), '02:00:00:00:00:02')
    await fill(added('DUID'), '00:01')
    expect(added('MAC address')).toHaveAccessibleDescription('Enter either a MAC address or a DUID.')
    await fill(added('DUID'), '')
    await queueDrawer()
    const path = [...SUBNET, 'static-mapping', 'nas']
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...path, 'mac'], value: '02:00:00:00:00:02' },
      { op: 'set', path: [...path, 'ip-address'], value: '192.0.2.150' },
    ])
  })

  it('keeps a range or a reservation in a subnet, unless it had none', async () => {
    await open()
    await click('Edit subnet 192.0.2.0/24')
    await click('Remove range 1')
    await click('Remove reservation 1')
    await queueDrawer()
    expect(screen.getByText('Add a range or a reservation.')).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
  })

  it('keeps a subnet editable that gives no addresses', async () => {
    await open('GUESTS')
    await click('Edit subnet 198.51.100.0/24')
    await fill(field('Lease time (seconds)'), '3600')
    await queueDrawer()
    expect(queuedOps()).toHaveLength(1)
  })

  it('adds a subnet with an ID that no network uses', async () => {
    await open()
    await click('Add subnet')
    expect(field('ID')).toHaveValue('10')
    await fill(field('Subnet'), '198.51.100.0/24')
    expect(field('Subnet')).toHaveAccessibleDescription('198.51.100.0/24 already exists. Enter another one.')
  })

  it('shows only some names of many reservations', async () => {
    const mappings = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [`pc${i}`, i === 1 ? { disable: {} } : {}]))
    load({
      'dhcp-server': { 'shared-network-name': { LAN: { subnet: { '192.0.2.0/24': { 'static-mapping': mappings } } } } },
    })
    await open()
    expect(row(/pc0, pc1 \(disabled\), pc2, pc3, pc4 and 2 more/)).toBeInTheDocument()
  })

  it('warns when the last subnet is deleted, which VyOS rejects', async () => {
    await open()
    await click('Delete subnet 192.0.2.0/24')
    expect(queuedOps()).toEqual([{ op: 'delete', path: SUBNET }])
    expect(screen.getByText(/doesn't accept a network without a subnet/)).toBeInTheDocument()
  })

  it('deletes the network and goes back to the list', async () => {
    await open()
    await click('Delete network LAN')
    expect(queuedOps()).toEqual([{ op: 'delete', path: LAN }])
    expect(screen.getByText('The list')).toBeInTheDocument()
  })
})
