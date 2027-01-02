import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { loadClient } from '../../test/client'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import Dhcpv6ServerPage from './Dhcpv6ServerPage'

const SUBNET = { 'subnet-id': '7', range: { 1: { start: '2001:db8::100', stop: '2001:db8::1ff' } } }
const SERVICE = {
  'dhcpv6-server': {
    preference: '10',
    'shared-network-name': { LAN: { description: 'Office', subnet: { '2001:db8::/64': SUBNET } } },
  },
}
const PATH = ['service', 'dhcpv6-server']
const network = (name: string) => [...PATH, 'shared-network-name', name]

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const check = (name: string) => userEvent.click(screen.getByRole('checkbox', { name }))
const row = (name: RegExp) => screen.getByRole('row', { name })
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

describe('Dhcpv6ServerPage', () => {
  it('asks before it disables a network that serves the own device', async () => {
    loadClient('2001:db8::5')
    renderWithProviders(<Dhcpv6ServerPage />)
    await screen.findByRole('row', { name: /LAN Office/ })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Disable DHCPv6 network LAN' })).not.toHaveAttribute('aria-disabled'))
    await click('Disable DHCPv6 network LAN')
    expect(screen.getByRole('dialog', { name: 'Disable DHCPv6 network LAN?' })).toHaveTextContent(
      'Your own device (2001:db8::5)',
    )
    expect(queuedOps()).toEqual([])
    await click('Disable')
    expect(queuedOps()).toEqual([{ op: 'set', path: [...network('LAN'), 'disable'] }])
  })

  it('asks before it deletes a network that serves the own device, and before the server is removed', async () => {
    loadClient('2001:db8::5')
    renderWithProviders(<Dhcpv6ServerPage />)
    await screen.findByRole('row', { name: /LAN Office/ })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete DHCPv6 network LAN' })).not.toHaveAttribute('aria-disabled'))
    await click('Delete DHCPv6 network LAN')
    expect(screen.getByRole('dialog', { name: 'Delete DHCPv6 network LAN?' })).toHaveTextContent('may get its address from here')
    expect(queuedOps()).toEqual([])
    await click('Delete')
    expect(queuedOps()).toEqual([{ op: 'delete', path: network('LAN') }])
    await click('Restore DHCPv6 network LAN')
    await click('Remove DHCPv6 server')
    expect(screen.getByRole('dialog', { name: 'Remove DHCPv6 server?' })).toHaveTextContent('may get its address from here')
  })

  it('does not ask about a server that is paused on the router', async () => {
    loadClient('2001:db8::5')
    load({ 'dhcpv6-server': { ...SERVICE['dhcpv6-server'], disable: {} } })
    renderWithProviders(<Dhcpv6ServerPage />)
    await screen.findByRole('row', { name: /LAN Office/ })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete DHCPv6 network LAN' })).not.toHaveAttribute('aria-disabled'))
    await click('Disable DHCPv6 network LAN')
    await click('Delete DHCPv6 network LAN')
    await click('Remove DHCPv6 server')
    expect(screen.getByRole('dialog', { name: 'Remove DHCPv6 server?' })).not.toHaveTextContent('own device')
  })

  it('waits for the address of the own device before the server is paused or removed', async () => {
    server.use(http.get('/api/access-addresses', () => new Promise(() => {})))
    renderWithProviders(<Dhcpv6ServerPage />)
    await screen.findByRole('row', { name: /LAN Office/ })
    expect(screen.getByRole('button', { name: 'Pause DHCPv6 server' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Remove DHCPv6 server' })).toBeDisabled()
  })

  it('asks before the server is paused, if it serves the own device', async () => {
    loadClient('2001:db8::5')
    renderWithProviders(<Dhcpv6ServerPage />)
    await screen.findByRole('row', { name: /LAN Office/ })
    await click('Pause DHCPv6 server')
    expect(screen.getByRole('dialog', { name: 'Pause DHCPv6 server?' })).toHaveTextContent('may get its address from here')
    expect(queuedOps()).toEqual([])
    await click('Pause')
    expect(queuedOps()).toEqual([{ op: 'set', path: [...PATH, 'disable'] }])
  })

  it('lists the networks with a link to their page', async () => {
    renderWithProviders(<Dhcpv6ServerPage />)
    expect(await screen.findByRole('row', { name: /LAN Office 2001:db8::\/64 none/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'LAN' })).toHaveAttribute('href', '/service/dhcpv6-server/networks/LAN')
  })

  it('shows how full the networks are, with prefixes on their own', async () => {
    const range = (value: unknown) => ({ subnet: { '2001:db8::/64': { range: { 1: value } } } })
    load({
      'dhcpv6-server': {
        'shared-network-name': {
          SMALL: range({ start: '2001:db8::1', stop: '2001:db8::a' }),
          HUGE: range({ prefix: '2001:db8::/64' }),
          PREFIXES: { subnet: { '2001:db8::/64': {} } },
        },
      },
    })
    const lease = (pool: string, count: number, delegated = false) => Array(count).fill({ pool, delegated })
    server.use(
      http.get('/api/dhcpv6/leases', () =>
        HttpResponse.json({
          leases: [lease('SMALL', 7), lease('SMALL', 1, true), lease('HUGE', 3), lease('PREFIXES', 2, true)].flat(),
        }),
      ),
    )
    renderWithProviders(<Dhcpv6ServerPage />)
    const usage = await screen.findByText('7 of 10 leased (70%)')
    expect(usage.parentElement?.innerHTML).toContain('color-yellow')
    expect(row(/^SMALL .* 1 prefix delegated/)).toBeInTheDocument()
    expect(row(/^HUGE .* none 3 leased/)).toBeInTheDocument()
    expect(row(/^PREFIXES .* no ranges ?2 prefixes delegated/)).toBeInTheDocument()
  })

  it('names the leases if only they fail, and keeps the networks usable', async () => {
    server.use(http.get('/api/dhcpv6/leases', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<Dhcpv6ServerPage />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load the leases')
    expect(row(/LAN .* 256 addresses/)).toBeInTheDocument()
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<Dhcpv6ServerPage />)
    expect(await screen.findByText(/failed to load service configuration/i)).toBeInTheDocument()
  })

  // A subnet without an ID or a range used to be dropped without a word.
  it('is switched on with a network, and rejects an incomplete subnet', async () => {
    load({})
    renderWithProviders(<Dhcpv6ServerPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Switch on DHCPv6 server' }))
    await fill(field('Name'), 'LAN')
    await fill(field('Subnet'), '2001:db8::/64')
    await fill(field('ID'), '')
    await click('Queue changes')
    expect(field('ID')).toHaveAccessibleDescription('Enter a number from 1 to 4294967294.')
    expect(field('First address')).toHaveAccessibleDescription('Enter the first address, or a prefix.')
    await click('Remove range 1')
    expect(screen.getByText('Add a range, a reservation or a prefix to delegate.')).toBeInTheDocument()
    expect(queuedOps()).toEqual([])

    await fill(field('ID'), '1')
    await click('Add range')
    await fill(field('First address'), '2001:db8::100')
    await fill(field('Last address'), '2001:db8::1ff')
    await click('Queue changes')
    const subnet = [...network('LAN'), 'subnet', '2001:db8::/64']
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...subnet, 'subnet-id'], value: '1' },
      { op: 'set', path: [...subnet, 'range', '1', 'start'], value: '2001:db8::100' },
      { op: 'set', path: [...subnet, 'range', '1', 'stop'], value: '2001:db8::1ff' },
    ])
    expect(row(/LAN New 2001:db8::\/64/)).toBeInTheDocument()
  })

  it('suggests a free subnet ID, and checks it against all networks', async () => {
    renderWithProviders(<Dhcpv6ServerPage />)
    await screen.findByText('Office')
    await click('Add network')
    expect(field('ID')).toHaveValue('8')
    await fill(field('ID'), '7')
    expect(field('ID')).toHaveAccessibleDescription('Already used by 2001:db8::/64.')
  })

  it('warns when the last network is deleted, which VyOS rejects', async () => {
    renderWithProviders(<Dhcpv6ServerPage />)
    await screen.findByText('Office')
    await click('Delete DHCPv6 network LAN')
    expect(queuedOps()).toEqual([{ op: 'delete', path: network('LAN') }])
    expect(screen.getByText(/doesn't accept the server without a network/)).toBeInTheDocument()
    await click('Pause DHCPv6 server')
    expect(screen.queryByText(/doesn't accept the server without a network/)).not.toBeInTheDocument()
  })

  it('disables a network from the list, and says that VyOS needs one', async () => {
    renderWithProviders(<Dhcpv6ServerPage />)
    await screen.findByText('Office')
    await click('Disable DHCPv6 network LAN')
    expect(queuedOps()).toEqual([{ op: 'set', path: [...network('LAN'), 'disable'] }])
    expect(screen.getByText(/All DHCPv6 networks are disabled/)).toBeInTheDocument()
  })

  it('changes the settings', async () => {
    renderWithProviders(<Dhcpv6ServerPage />)
    await screen.findByText('Office')
    await fill(field('Preference'), '256')
    expect(field('Preference')).toHaveAccessibleDescription('Enter a number from 0 to 255.')
    await fill(field('Preference'), '')
    await check("Don't add routes for delegated prefixes")
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: [...PATH, 'preference'] },
      { op: 'set', path: [...PATH, 'disable-route-autoinstall'] },
    ])
  })
})
