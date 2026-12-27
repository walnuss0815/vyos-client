import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import DhcpNetworksPage from './DhcpNetworksPage'

const SUBNET = { 'subnet-id': '7', range: { 0: { start: '192.0.2.1', stop: '192.0.2.10' } } }
const NETWORK = { authoritative: {}, subnet: { '192.0.2.0/24': SUBNET } }
const PATH = ['service', 'dhcp-server']
const network = (name: string) => [...PATH, 'shared-network-name', name]

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const row = (name: RegExp) => screen.getByRole('row', { name })
const load = (dhcp?: unknown) =>
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: { 'dhcp-server': dhcp } })))
const lease = (count: number) =>
  server.use(
    http.get('/api/dhcp/leases', () => HttpResponse.json({ leases: Array(count).fill({ pool: 'LAN' }) })),
  )

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load({ 'shared-network-name': { LAN: NETWORK } })
  lease(1)
})

describe('DhcpNetworksPage', () => {
  it('lists the networks with their usage and a link to their page', async () => {
    renderWithProviders(<DhcpNetworksPage />)
    await screen.findByText('1 of 10 leased (10%)')
    expect(row(/LAN Authoritative 192.0.2.0\/24/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'LAN' })).toHaveAttribute('href', '/service/dhcp-server/networks/LAN')
  })

  it.each([
    [6, 'green'],
    [7, 'yellow'],
    [9, 'red'],
  ])('shows the usage of %i of 10 addresses in %s', async (count, color) => {
    lease(count)
    renderWithProviders(<DhcpNetworksPage />)
    const usage = await screen.findByText(`${count} of 10 leased (${count * 10}%)`)
    expect(usage.parentElement?.innerHTML).toContain(`color-${color}`)
  })

  // This used to read "Failed to load DHCP configuration."
  it('names the leases if only they fail, and keeps the networks usable', async () => {
    server.use(http.get('/api/dhcp/leases', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<DhcpNetworksPage />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load the leases')
    expect(row(/LAN .* 10 addresses/)).toBeInTheDocument()
  })

  it('does not ask for leases while the server is paused', async () => {
    load({ disable: {}, 'shared-network-name': { LAN: NETWORK } })
    server.use(http.get('/api/dhcp/leases', () => HttpResponse.json({ error: 'not running' }, { status: 502 })))
    renderWithProviders(<DhcpNetworksPage />)
    expect(await screen.findByRole('row', { name: /LAN .* 10 addresses/ })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  // A half-filled first range used to be dropped without a word.
  it('is switched on with a network, and rejects an incomplete subnet', async () => {
    load()
    renderWithProviders(<DhcpNetworksPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Switch on DHCP server' }))
    await fill(field('Name'), 'LAN')
    await fill(field('Subnet'), '192.0.2.0/24')
    await fill(field('First address'), '192.0.2.100')
    await click('Queue changes')
    expect(field('Last address')).toHaveAccessibleDescription('Enter the last address.')
    await click('Remove range 1')
    expect(screen.getByText('Add a range or a reservation.')).toBeInTheDocument()
    expect(queuedOps()).toEqual([])

    await click('Add range')
    await fill(field('First address'), '192.0.2.100')
    await fill(field('Last address'), '192.0.2.199')
    await fill(field('Default router'), '192.0.2.1')
    await click('Queue changes')
    const subnet = [...network('LAN'), 'subnet', '192.0.2.0/24']
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...subnet, 'option', 'default-router'], value: '192.0.2.1' },
      { op: 'set', path: [...subnet, 'subnet-id'], value: '1' },
      { op: 'set', path: [...subnet, 'range', '0', 'start'], value: '192.0.2.100' },
      { op: 'set', path: [...subnet, 'range', '0', 'stop'], value: '192.0.2.199' },
    ])
    expect(row(/LAN New 192.0.2.0\/24 100 addresses/)).toBeInTheDocument()
  })

  it('checks a new network against all others', async () => {
    renderWithProviders(<DhcpNetworksPage />)
    await screen.findByRole('link', { name: 'LAN' })
    await click('Add network')
    expect(field('ID')).toHaveValue('8')
    await fill(field('ID'), '7')
    expect(field('ID')).toHaveAccessibleDescription('Already used by 192.0.2.0/24.')
    await fill(field('Name'), 'LAN')
    expect(field('Name')).toHaveAccessibleDescription('LAN already exists.')
    await fill(field('Subnet'), '192.0.0.0/16')
    expect(field('Subnet')).toHaveAccessibleDescription('Overlaps with 192.0.2.0/24.')
    await fill(field('Subnet'), '192.0.2.128/25')
    expect(field('Subnet')).toHaveAccessibleDescription('Overlaps with 192.0.2.0/24.')
    await fill(field('Subnet'), '192.0.3.1/24')
    expect(field('Subnet')).toHaveAccessibleDescription('Use 192.0.3.0/24 for the whole network.')
  })

  it('offers to remove the server with its last network, because VyOS needs one', async () => {
    renderWithProviders(<DhcpNetworksPage />)
    await screen.findByRole('link', { name: 'LAN' })
    await click('Delete DHCP network LAN')
    expect(screen.getByText(/doesn't accept the server without a network/)).toBeInTheDocument()
    await click('Remove the server too')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: network('LAN') },
      { op: 'delete', path: PATH },
    ])
    expect(within(screen.getByRole('group', { name: 'DHCP server' })).getByText('To be deleted')).toBeInTheDocument()
    await click('Restore DHCP server')
    expect(queuedOps()).toEqual([{ op: 'delete', path: network('LAN') }])
    await click('Pause DHCP server')
    expect(screen.queryByText(/doesn't accept the server without a network/)).not.toBeInTheDocument()
  })
})
