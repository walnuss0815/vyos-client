import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { loadClient } from '../../test/client'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import Dhcpv6NetworkPage from './Dhcpv6NetworkPage'

const SERVICE = {
  'dhcpv6-server': {
    'shared-network-name': {
      LAN: {
        subnet: {
          '2001:db8::/64': {
            'subnet-id': '7',
            range: { 1: { start: '2001:db8::100', stop: '2001:db8::1ff' } },
            'static-mapping': { printer: { mac: '02:00:00:00:00:01', 'ipv6-address': '2001:db8::10' } },
          },
        },
      },
      GUESTS: { subnet: { '2001:db8:1::/64': { 'subnet-id': '9' } } },
    },
  },
}
const LAN = ['service', 'dhcpv6-server', 'shared-network-name', 'LAN']
const SUBNET = [...LAN, 'subnet', '2001:db8::/64']

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const row = (name: RegExp) => screen.getByRole('row', { name })
const drawer = () => within(screen.getByRole('dialog'))
const queueDrawer = () => userEvent.click(drawer().getByRole('button', { name: 'Queue changes' }))
const load = (data: unknown) =>
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({ data: new URL(request.url).searchParams.get('path') === 'service' ? data : {} }),
    ),
  )

beforeEach(() => {
  loadClient('203.0.113.5')
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load(SERVICE)
})

const entry = (name: string) => within(screen.getByRole('group', { name }))

async function open(name = 'LAN') {
  renderWithProviders(
    <Routes>
      <Route path="/service/dhcpv6-server/networks" element="The list" />
      <Route path="/service/dhcpv6-server/networks/:name" element={<Dhcpv6NetworkPage />} />
    </Routes>,
    { route: `/service/dhcpv6-server/networks/${name}` },
  )
  await screen.findByRole('link', { name: 'Networks' })
}

describe('Dhcpv6NetworkPage', () => {
  it('asks before it deletes what serves the own device', async () => {
    loadClient('2001:db8::5')
    await open()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete subnet 2001:db8::/64' })).not.toHaveAttribute('aria-disabled'))
    await click('Delete subnet 2001:db8::/64')
    expect(screen.getByRole('dialog', { name: 'Delete subnet 2001:db8::/64?' })).toHaveTextContent('may get its address from here')
    await click('Cancel')
    await click('Delete network LAN')
    expect(screen.getByRole('dialog', { name: 'Delete network LAN?' })).toHaveTextContent('may get its address from here')
    expect(queuedOps()).toEqual([])
    await click('Delete')
    expect(queuedOps()).toEqual([{ op: 'delete', path: LAN }])
  })

  it('waits for the address of the own device before it deletes the network', async () => {
    server.use(http.get('/api/access-addresses', () => new Promise(() => {})))
    await open()
    expect(screen.getByRole('button', { name: 'Delete network LAN' })).toBeDisabled()
  })

  it('warns in red when the checkbox disables what serves the own device', async () => {
    loadClient('2001:db8::5')
    await open()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete subnet 2001:db8::/64' })).not.toHaveAttribute('aria-disabled'))
    await userEvent.click(screen.getByRole('checkbox', { name: 'Disable this network' }))
    expect(screen.getByText(/Your own device \(2001:db8::5\) may get its address from here/)).toBeInTheDocument()
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<Dhcpv6NetworkPage />)
    expect(await screen.findByText(/failed to load service configuration/i)).toBeInTheDocument()
  })

  it('lists the subnets and changes the network', async () => {
    await open()
    expect(row(/2001:db8::\/64 7 2001:db8::100 - 2001:db8::1ff printer/)).toBeInTheDocument()
    await fill(field('Description'), 'Office')
    await click('Settings for the devices')
    await userEvent.type(choice('Name servers'), '2001:db8::53,')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...LAN, 'option', 'name-server'], value: '2001:db8::53', additive: true },
      { op: 'set', path: [...LAN, 'description'], value: 'Office' },
    ])
  })

  it('adds a subnet with an ID that no network uses', async () => {
    await open()
    await click('Add subnet')
    expect(field('ID')).toHaveValue('10')
    await fill(field('Subnet'), '2001:db8:1::/64')
    expect(field('Subnet')).toHaveAccessibleDescription('2001:db8:1::/64 already exists. Enter another one.')
    await fill(field('Subnet'), '2001:db8:2::/64')
    await fill(field('Or a prefix'), '2001:db8::/80')
    expect(field('Or a prefix')).toHaveAccessibleDescription('Not in 2001:db8:2::/64.')
    await fill(field('Or a prefix'), '2001:db8:2::/80')
    await queueDrawer()
    const path = [...LAN, 'subnet', '2001:db8:2::/64']
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...path, 'subnet-id'], value: '10' },
      { op: 'set', path: [...path, 'range', '1', 'prefix'], value: '2001:db8:2::/80' },
    ])
  })

  it('checks ranges like VyOS', async () => {
    await open()
    await click('Edit subnet 2001:db8::/64')
    await fill(field('Last address'), '2001:db8::1')
    expect(field('Last address')).toHaveAccessibleDescription("Can't be before the first address.")
    await fill(field('Last address'), '2001:db8:1::1')
    expect(field('Last address')).toHaveAccessibleDescription('Not in 2001:db8::/64.')
    await fill(field('Last address'), '')
    await queueDrawer()
    expect(field('Last address')).toHaveAccessibleDescription('Enter the last address.')
  })

  it('changes a reservation, which needs exactly one ID of the device', async () => {
    await open()
    await click('Edit subnet 2001:db8::/64')
    const reservation = entry('reservation 1')
    expect(reservation.getByRole('textbox', { name: 'Host name' })).toHaveAttribute('readonly')
    await fill(reservation.getByRole('textbox', { name: 'DUID' }), '00:01:ab')
    await queueDrawer()
    const mac = reservation.getByRole('textbox', { name: 'MAC address' })
    expect(mac).toHaveAccessibleDescription('Enter either a MAC address or a DUID.')
    await fill(mac, '')
    await queueDrawer()
    expect(queuedOps()).toEqual([
      { op: 'delete', path: [...SUBNET, 'static-mapping', 'printer', 'mac'] },
      { op: 'set', path: [...SUBNET, 'static-mapping', 'printer', 'duid'], value: '00:01:ab' },
    ])
  })

  it('checks and adds a prefix to delegate', async () => {
    await open()
    await click('Edit subnet 2001:db8::/64')
    await click('Add prefix')
    const prefix = entry('prefix 1')
    await fill(prefix.getByRole('textbox', { name: 'Prefix' }), '2001:db8:100::')
    await fill(prefix.getByRole('textbox', { name: 'Length' }), '32')
    expect(prefix.getByRole('textbox', { name: 'Length' })).toHaveAccessibleDescription(
      'Use 2001:db8::/32 for the whole network.',
    )
    await fill(prefix.getByRole('textbox', { name: 'Length' }), '48')
    await fill(prefix.getByRole('textbox', { name: 'Length for each router' }), '40')
    expect(prefix.getByRole('textbox', { name: 'Length for each router' })).toHaveAccessibleDescription(
      'Enter at least 48.',
    )
    await fill(prefix.getByRole('textbox', { name: 'Length for each router' }), '56')
    await queueDrawer()
    const path = [...SUBNET, 'prefix-delegation', 'prefix', '2001:db8:100::']
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...path, 'prefix-length'], value: '48' },
      { op: 'set', path: [...path, 'delegated-length'], value: '56' },
    ])
  })

  it('keeps a subnet editable that gives no addresses', async () => {
    await open('GUESTS')
    await click('Edit subnet 2001:db8:1::/64')
    await click('Lease times')
    await fill(field('Default (seconds)'), '3600')
    await queueDrawer()
    expect(queuedOps()).toHaveLength(1)
  })

  it('warns when the last subnet is deleted, which VyOS rejects', async () => {
    await open()
    await click('Delete subnet 2001:db8::/64')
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
