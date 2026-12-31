import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import DhcpRelayPage from './DhcpRelayPage'

const SERVICE = {
  'dhcp-relay': { 'listen-interface': 'eth1', 'upstream-interface': 'eth0', server: '192.0.2.10', disable: {} },
  'dhcpv6-relay': {
    'listen-interface': { eth1: {} },
    'upstream-interface': { eth0: { address: '2001:db8::10' } },
  },
}
const V4 = ['service', 'dhcp-relay']
const V6 = ['service', 'dhcpv6-relay']

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const choice = (name: string) => screen.getByRole('combobox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const load = (data: unknown) =>
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({ data: new URL(request.url).searchParams.get('path') === 'service' ? data : {} }),
    ),
  )

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load(SERVICE)
})

const form = (name: string) => within(screen.getByRole('form', { name: `${name} settings` }))
const entry = (name: string) => within(screen.getByRole('group', { name }))
const queueForm = (name: string) => userEvent.click(form(name).getByRole('button', { name: 'Queue changes' }))

describe('DhcpRelayPage', () => {
  it('shows both relays with their own state', async () => {
    renderWithProviders(<DhcpRelayPage />)
    expect(await screen.findByRole('group', { name: 'DHCP relay' })).toHaveTextContent('Paused')
    expect(screen.getByRole('group', { name: 'DHCPv6 relay' })).toHaveTextContent('On')
    expect(form('DHCP relay').getByText('192.0.2.10')).toBeInTheDocument()
    expect(form('DHCPv6 relay').getByText('2001:db8::10')).toBeInTheDocument()
    // VyOS is going to drop it, so it only shows if it is used.
    expect(screen.queryByText('Interfaces for both directions')).not.toBeInTheDocument()
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<DhcpRelayPage />)
    expect(await screen.findByText(/failed to load service configuration/i)).toBeInTheDocument()
  })

  it('switches the IPv4 relay on once it is complete', async () => {
    load({})
    renderWithProviders(<DhcpRelayPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Switch on DHCP relay' }))
    await userEvent.type(choice('Listen interfaces'), 'eth1,')
    await queueForm('DHCP relay')
    expect(choice('Upstream interfaces')).toHaveAccessibleDescription('Enter at least one interface.')
    expect(choice('DHCP servers')).toHaveAccessibleDescription('Enter at least one server.')
    await userEvent.type(choice('Upstream interfaces'), 'eth0,')
    await userEvent.type(choice('DHCP servers'), '192.0.2.10,')
    await queueForm('DHCP relay')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...V4, 'server'], value: '192.0.2.10', additive: true },
      { op: 'set', path: [...V4, 'listen-interface'], value: 'eth1', additive: true },
      { op: 'set', path: [...V4, 'upstream-interface'], value: 'eth0', additive: true },
    ])
  })

  it('rejects the old interfaces together with the new ones, like VyOS', async () => {
    load({ 'dhcp-relay': { interface: ['eth0', 'eth1'], server: '192.0.2.10' } })
    renderWithProviders(<DhcpRelayPage />)
    await userEvent.type(await screen.findByRole('combobox', { name: 'Listen interfaces' }), 'eth1,')
    await queueForm('DHCP relay')
    expect(choice('Listen interfaces')).toHaveAccessibleDescription(
      "Can't be combined with the interfaces for both directions.",
    )
  })

  it('says which address of the DHCPv6 server to enter', async () => {
    renderWithProviders(<DhcpRelayPage />)
    await screen.findByRole('group', { name: 'DHCPv6 relay' })
    const hint = entry('upstream interface 1').getByRole('button', { name: /^If the server runs VyOS, enter its link-local address/ })
    expect(hint).toBeInTheDocument()
  })

  it('changes the IPv6 relay, in which every upstream interface needs a server', async () => {
    renderWithProviders(<DhcpRelayPage />)
    await screen.findByRole('group', { name: 'DHCPv6 relay' })
    await click('Add upstream interface')
    await fill(entry('upstream interface 2').getByRole('combobox', { name: 'Interface' }), 'eth2')
    await queueForm('DHCPv6 relay')
    const servers = entry('upstream interface 2').getByRole('combobox', { name: 'DHCPv6 servers' })
    expect(servers).toHaveAccessibleDescription('Enter at least one server.')
    await userEvent.type(servers, '2001:db8:1::1,')
    await fill(entry('listen interface 1').getByRole('textbox', { name: 'Address' }), '2001:db8::1')
    await queueForm('DHCPv6 relay')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...V6, 'listen-interface', 'eth1', 'address'], value: '2001:db8::1' },
      { op: 'set', path: [...V6, 'upstream-interface', 'eth2', 'address'], value: '2001:db8:1::1', additive: true },
    ])
  })
})
