import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import NetworksPage from './NetworksPage'

const CONTAINER = {
  network: {
    lan: { description: 'Containers', prefix: ['172.20.0.0/24', 'fd00:1::/64'], gateway: '172.20.0.254' },
    iot: { prefix: '192.168.5.0/24', type: { macvlan: { mode: 'bridge', parent: 'eth1' } } },
  },
}
const path = (name: string, ...rest: string[]) => ['container', 'network', name, ...rest]

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({ data: new URL(request.url).searchParams.get('path') === 'container' ? CONTAINER : {} }),
    ),
  )
})

async function openForm(button: string, focus: string) {
  renderWithProviders(<NetworksPage />)
  await userEvent.click(await screen.findByRole('button', { name: button }))
  await waitFor(() => expect(field(focus)).toHaveFocus())
}

const USED = { ...CONTAINER, name: { web: { image: 'nginx:1.25', network: { lan: {} } } } }
const load = (data: object) =>
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({ data: new URL(request.url).searchParams.get('path') === 'container' ? data : {} }),
    ),
  )
const runIn = (containerName: string) =>
  server.use(http.get('/api/system/self-upgrade', () => HttpResponse.json({ enabled: true, containerName })))

describe('NetworksPage', () => {
  it('asks before it deletes a network that a container uses', async () => {
    load(USED)
    renderWithProviders(<NetworksPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete network lan' }))
    expect(screen.getByRole('dialog')).toHaveTextContent(/Used by web\. VyOS rejects the commit/)
    expect(queuedOps()).toEqual([])
    await click('Cancel')
    await click('Delete network iot')
    expect(queuedOps()).toEqual([{ op: 'delete', path: path('iot') }])
  })

  it.each([
    ['does not know its container', undefined, /If this app runs in web: Its interface then leaves the VRF/],
    ['runs in a container of the network', 'web', /^This app runs in a container on this network\. Its interface/],
  ])('warns in red before a VRF is chosen for a network if this app %s', async (_name, own, text) => {
    load(USED)
    if (own) runIn(own)
    await openForm('Edit network lan', 'Description')
    expect(screen.queryByText(text)).not.toBeInTheDocument()
    await fill(choice('VRF'), 'mgmt')
    expect(screen.getByText(text)).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toHaveTextContent(/you can no longer reach the app/)
  })

  it('does not warn about a VRF if this app runs in another container, or the network is unused', async () => {
    load({ ...USED, name: { ...USED.name, other: { image: 'x', network: { iot: {} } } } })
    runIn('other')
    await openForm('Edit network lan', 'Description')
    await fill(choice('VRF'), 'mgmt')
    expect(screen.queryByText(/This app runs in a container on this network/)).not.toBeInTheDocument()
    expect(screen.queryByText(/If this app runs in/)).not.toBeInTheDocument()
  })

  it('lists the networks', async () => {
    renderWithProviders(<NetworksPage />)
    await screen.findByText('lan')
    const rows = screen.getAllByRole('row').slice(1)
    expect(rows.map((row) => within(row).getAllByRole('cell').slice(0, -1).map((cell) => cell.textContent))).toEqual([
      ['iot', '192.168.5.0/24', 'first address', 'macvlan on eth1', ''],
      ['lan', '172.20.0.0/24, fd00:1::/64', '172.20.0.254', 'bridge', 'Containers'],
    ])
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<NetworksPage />)
    expect(await screen.findByText(/failed to load container configuration/i)).toBeInTheDocument()
  })

  it('adds a network in one go', async () => {
    await openForm('Add network', 'Name')
    await fill(field('Name'), 'dmz')
    await userEvent.type(choice('Prefixes'), '172.21.0.0/24{Enter}fd00:2::/64')
    await userEvent.type(choice('Gateways'), '172.21.0.1')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('dmz', 'prefix'), value: '172.21.0.0/24', additive: true },
      { op: 'set', path: path('dmz', 'prefix'), value: 'fd00:2::/64', additive: true },
      { op: 'set', path: path('dmz', 'gateway'), value: '172.21.0.1', additive: true },
    ])
  })

  it('rejects what VyOS rejects', async () => {
    await openForm('Add network', 'Name')
    await fill(field('Name'), 'twelve-chars')
    expect(field('Name')).toHaveAccessibleDescription('Enter at most 11 characters.')
    await click('Queue changes')
    expect(choice('Prefixes')).toHaveAccessibleDescription('Enter a prefix.')
    await userEvent.type(choice('Prefixes'), '172.21.0.5/24{Enter}')
    expect(choice('Prefixes')).toHaveAccessibleDescription(/Use 172\.21\.0\.0\/24/)
    await click('Remove 172.21.0.5/24')
    await userEvent.type(choice('Prefixes'), '172.21.0.0/24{Enter}172.22.0.0/24{Enter}')
    expect(choice('Prefixes')).toHaveAccessibleDescription(/at most one IPv4/)
    await userEvent.type(choice('Gateways'), 'fd00::1{Enter}')
    expect(choice('Gateways')).toHaveAccessibleDescription('fd00::1 needs an IPv6 prefix.')
    expect(queuedOps()).toEqual([])
  })

  it('needs an interface and a mode for macvlan, and no VRF', async () => {
    await openForm('Edit network lan', 'Description')
    await userEvent.selectOptions(choice('Type'), 'macvlan')
    await fill(choice('VRF'), 'red')
    await click('Queue changes')
    expect(choice('Interface')).toHaveAccessibleDescription('Enter an interface.')
    expect(choice('Mode')).toHaveAccessibleDescription('Choose a mode.')
    expect(choice('VRF')).toHaveAccessibleDescription('Not possible with macvlan.')
    await userEvent.clear(choice('VRF'))
    await fill(choice('Interface'), 'eth2')
    await userEvent.selectOptions(choice('Mode'), 'private')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('lan', 'type', 'macvlan', 'mode'), value: 'private' },
      { op: 'set', path: path('lan', 'type', 'macvlan', 'parent'), value: 'eth2' },
    ])
  })

  it('deletes a network', async () => {
    renderWithProviders(<NetworksPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete network lan' }))
    expect(queuedOps()).toEqual([{ op: 'delete', path: path('lan') }])
  })
})
