import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { loadClient } from '../../test/client'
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
  loadClient('203.0.113.5')
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load({ 'shared-network-name': { LAN: NETWORK } })
  lease(1)
})

describe('DhcpNetworksPage', () => {
  it('asks before it disables a network that serves the own device', async () => {
    loadClient('192.0.2.5')
    renderWithProviders(<DhcpNetworksPage />)
    await screen.findByText('1 of 10 leased (10%)')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Disable DHCP network LAN' })).not.toHaveAttribute('aria-disabled'))
    await click('Disable DHCP network LAN')
    expect(screen.getByRole('dialog', { name: 'Disable DHCP network LAN?' })).toHaveTextContent(
      'Your own device (192.0.2.5) may get its address from here',
    )
    expect(queuedOps()).toEqual([])
    await click('Disable')
    expect(queuedOps()).toEqual([{ op: 'set', path: [...network('LAN'), 'disable'] }])
  })

  it('asks before it deletes a network that serves the own device', async () => {
    loadClient('192.0.2.5')
    renderWithProviders(<DhcpNetworksPage />)
    await screen.findByText('1 of 10 leased (10%)')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete DHCP network LAN' })).not.toHaveAttribute('aria-disabled'))
    await click('Delete DHCP network LAN')
    expect(screen.getByRole('dialog', { name: 'Delete DHCP network LAN?' })).toHaveTextContent('may get its address from here')
    expect(queuedOps()).toEqual([])
    await click('Delete')
    expect(queuedOps()).toEqual([{ op: 'delete', path: network('LAN') }])
  })

  it('asks before the server is removed, if it serves the own device', async () => {
    loadClient('192.0.2.5')
    renderWithProviders(<DhcpNetworksPage />)
    await screen.findByText('1 of 10 leased (10%)')
    await click('Remove DHCP server')
    expect(screen.getByRole('dialog', { name: 'Remove DHCP server?' })).toHaveTextContent('may get its address from here')
    await click('Remove')
    expect(queuedOps()).toEqual([{ op: 'delete', path: PATH }])
  })

  it('asks before the server is paused, if it serves the own device', async () => {
    loadClient('192.0.2.5')
    renderWithProviders(<DhcpNetworksPage />)
    await screen.findByText('1 of 10 leased (10%)')
    await click('Pause DHCP server')
    expect(screen.getByRole('dialog', { name: 'Pause DHCP server?' })).toHaveTextContent('may get its address from here')
    expect(queuedOps()).toEqual([])
    await click('Pause')
    expect(queuedOps()).toEqual([{ op: 'set', path: [...PATH, 'disable'] }])
  })

  it('asks in general if the address of the own device is not known', async () => {
    server.use(http.get('/api/access-addresses', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<DhcpNetworksPage />)
    await screen.findByText('1 of 10 leased (10%)')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Disable DHCP network LAN' })).not.toHaveAttribute('aria-disabled'))
    await click('Disable DHCP network LAN')
    expect(screen.getByRole('dialog', { name: 'Disable DHCP network LAN?' })).toHaveTextContent(
      "The router couldn't tell where your own device is",
    )
    expect(queuedOps()).toEqual([])
    await click('Disable')
    expect(queuedOps()).toEqual([{ op: 'set', path: [...network('LAN'), 'disable'] }])
  })

  it.each([
    ['a proxy', '172.20.0.2', true],
    ['a tunnel', '127.0.0.1', false],
  ])('asks in general if the user is connected through %s', async (_, client, proxied) => {
    loadClient(client, { proxied })
    renderWithProviders(<DhcpNetworksPage />)
    await screen.findByText('1 of 10 leased (10%)')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete DHCP network LAN' })).not.toHaveAttribute('aria-disabled'))
    await click('Delete DHCP network LAN')
    expect(screen.getByRole('dialog')).toHaveTextContent("The router couldn't tell where your own device is")
    expect(queuedOps()).toEqual([])
  })

  it('keeps the question open while the address of the own device fails again', async () => {
    let requests = 0
    server.use(
      http.get('/api/access-addresses', async () => {
        requests++
        // The second try is slow, so that the query is pending again for a while.
        if (requests > 1) await delay(300)
        return HttpResponse.json({ error: 'unreachable' }, { status: 502 })
      }),
    )
    const { queryClient } = renderWithProviders(<DhcpNetworksPage />)
    await screen.findByText('1 of 10 leased (10%)')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Disable DHCP network LAN' })).not.toHaveAttribute('aria-disabled'))
    await click('Disable DHCP network LAN')
    expect(screen.getByRole('dialog', { name: 'Disable DHCP network LAN?' })).toBeInTheDocument()

    const retry = queryClient.invalidateQueries({ queryKey: ['access-addresses'] })
    await waitFor(() => expect(requests).toBe(2))
    // While the second try runs:
    expect(screen.getByRole('dialog', { name: 'Disable DHCP network LAN?' })).toBeInTheDocument()
    await retry
    expect(screen.getByRole('dialog', { name: 'Disable DHCP network LAN?' })).toHaveTextContent(
      "The router couldn't tell where your own device is",
    )
    expect(screen.getByRole('button', { name: 'Disable DHCP network LAN' })).not.toHaveAttribute('aria-disabled')
  })

  it('does not ask about a network that is disabled on the router, or a server that is paused', async () => {
    loadClient('192.0.2.5')
    load({
      'shared-network-name': {
        OFF: { disable: {}, subnet: { '192.0.2.0/24': SUBNET } },
        OTHER: { subnet: { '198.51.100.0/24': { 'subnet-id': '9' } } },
      },
    })
    renderWithProviders(<DhcpNetworksPage />)
    await screen.findByRole('link', { name: 'OFF' })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete DHCP network OFF' })).not.toHaveAttribute('aria-disabled'))
    await click('Delete DHCP network OFF')
    await click('Pause DHCP server')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(queuedOps()).toEqual([
      { op: 'delete', path: network('OFF') },
      { op: 'set', path: [...PATH, 'disable'] },
    ])
  })

  it('does not ask about the networks of a server that is paused on the router', async () => {
    loadClient('192.0.2.5')
    load({ disable: {}, 'shared-network-name': { LAN: NETWORK } })
    renderWithProviders(<DhcpNetworksPage />)
    await screen.findByRole('link', { name: 'LAN' })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete DHCP network LAN' })).not.toHaveAttribute('aria-disabled'))
    await click('Disable DHCP network LAN')
    await click('Delete DHCP network LAN')
    await click('Remove DHCP server')
    expect(screen.getByRole('dialog', { name: 'Remove DHCP server?' })).not.toHaveTextContent('own device')
  })

  it('does not warn about a new subnet that is added as disabled', async () => {
    loadClient('198.51.100.5')
    renderWithProviders(<DhcpNetworksPage />)
    await screen.findByRole('link', { name: 'LAN' })
    await click('Add network')
    await fill(field('Subnet'), '198.51.100.0/24')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Disable this subnet' }))
    expect(screen.queryByText(/Your own device/)).not.toBeInTheDocument()
  })

  it('disables a network at once if the own device is somewhere else', async () => {
    loadClient('203.0.113.5')
    renderWithProviders(<DhcpNetworksPage />)
    await screen.findByText('1 of 10 leased (10%)')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Disable DHCP network LAN' })).not.toHaveAttribute('aria-disabled'))
    await click('Disable DHCP network LAN')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(queuedOps()).toEqual([{ op: 'set', path: [...network('LAN'), 'disable'] }])
  })

  it('waits for the address of the own device before it disables a network', async () => {
    server.use(http.get('/api/access-addresses', () => new Promise(() => {})))
    renderWithProviders(<DhcpNetworksPage />)
    await screen.findByText('1 of 10 leased (10%)')
    expect(screen.getByRole('button', { name: 'Disable DHCP network LAN' })).toHaveAttribute('aria-disabled', 'true')
    await click('Disable DHCP network LAN')
    expect(screen.getByRole('button', { name: 'Delete DHCP network LAN' })).toHaveAttribute('aria-disabled', 'true')
    // The server is locked as well, or its question would have no text.
    expect(screen.getByRole('button', { name: 'Pause DHCP server' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Remove DHCP server' })).toBeDisabled()
    expect(queuedOps()).toEqual([])
  })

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
    expect(field('Name')).toHaveAccessibleDescription('LAN already exists. Enter another one.')
    await fill(field('Subnet'), '192.0.0.0/16')
    expect(field('Subnet')).toHaveAccessibleDescription('Overlaps with 192.0.2.0/24.')
    await fill(field('Subnet'), '192.0.2.128/25')
    expect(field('Subnet')).toHaveAccessibleDescription('Overlaps with 192.0.2.0/24.')
    await fill(field('Subnet'), '192.0.3.1/24')
    expect(field('Subnet')).toHaveAccessibleDescription('Use 192.0.3.0/24 for the whole network.')
  })

  it('disables a network from the list, and says that VyOS needs one', async () => {
    renderWithProviders(<DhcpNetworksPage />)
    await screen.findByRole('link', { name: 'LAN' })
    await click('Disable DHCP network LAN')
    expect(queuedOps()).toEqual([{ op: 'set', path: [...network('LAN'), 'disable'] }])
    expect(row(/LAN Authoritative Disabled Changed/)).toBeInTheDocument()
    expect(screen.getByText(/All DHCP networks are disabled/)).toBeInTheDocument()
    await click('Enable DHCP network LAN')
    expect(screen.queryByText(/All DHCP networks are disabled/)).not.toBeInTheDocument()
  })

  it('shows no usage for a disabled network, whose leases VyOS leaves out', async () => {
    load({ 'shared-network-name': { LAN: NETWORK, OLD: { ...NETWORK, disable: {} } } })
    renderWithProviders(<DhcpNetworksPage />)
    await screen.findByText('1 of 10 leased (10%)')
    expect(row(/OLD .* 10 addresses/)).toBeInTheDocument()
  })

  it('changes where the server answers, and warns about devices that lose it', async () => {
    renderWithProviders(<DhcpNetworksPage />)
    await screen.findByRole('link', { name: 'LAN' })
    await click('Where the server answers, and its log')
    const list = (name: string) => screen.getByRole('combobox', { name })
    await userEvent.type(list('Only on these interfaces'), 'eth1,')
    expect(screen.getByText(/Devices on all other interfaces get no addresses/)).toBeInTheDocument()
    await userEvent.type(list('Only for relays, on these addresses'), '192.0.2.1,')
    expect(screen.getByText('Choose either interfaces or addresses.')).toBeInTheDocument()
    await click('Remove eth1')
    expect(screen.getByText(/only answers requests from DHCP relays/)).toBeInTheDocument()
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'set', path: [...PATH, 'listen-address'], value: '192.0.2.1', additive: true }])
  })

  it('needs all of the high availability', async () => {
    renderWithProviders(<DhcpNetworksPage />)
    await screen.findByRole('link', { name: 'LAN' })
    await click('High availability')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'This router is the' }), 'primary')
    await click('Queue changes')
    expect(field('Host name of the other router')).toHaveAccessibleDescription('Enter its host name.')
    await fill(field('Host name of the other router'), 'router2')
    await fill(field('Address of the other router'), '192.0.2.2')
    await fill(screen.getByRole('combobox', { name: 'Address of this router' }), '192.0.2.99')
    expect(await screen.findByText(/No interface of this router has the address 192.0.2.99/)).toBeInTheDocument()
    await fill(screen.getByRole('combobox', { name: 'Certificate of this router' }), 'router1')
    expect(screen.getByText('Choose the authority too.')).toBeInTheDocument()
    await fill(screen.getByRole('combobox', { name: 'Certificate of this router' }), '')
    await click('Queue changes')
    expect(queuedOps().map(({ path, value }) => [path.at(-1), value])).toEqual([
      ['status', 'primary'],
      ['source-address', '192.0.2.99'],
      ['remote', '192.0.2.2'],
      ['name', 'router2'],
    ])
  })

  it('says if nobody can ask for the names of the devices', async () => {
    renderWithProviders(<DhcpNetworksPage />)
    await screen.findByRole('link', { name: 'LAN' })
    await userEvent.click(screen.getByRole('checkbox', { name: 'Names of the devices in DNS' }))
    expect(screen.getByText(/DNS forwarding is off/)).toBeInTheDocument()
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'set', path: [...PATH, 'hostfile-update'] }])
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
