import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders, routerHas } from '../../test/testUtils'
import ConntrackSyncPage from './ConntrackSyncPage'

const CONNTRACK_SYNC = {
  'accept-protocol': 'tcp',
  'failover-mechanism': { vrrp: { 'sync-group': 'INTERNAL' } },
  interface: { eth1: { peer: '192.0.2.2' } },
}
const HA = { vrrp: { 'sync-group': { INTERNAL: { member: 'OUTSIDE' } } } }
const PATH = ['service', 'conntrack-sync']

const statusRequest = vi.fn()
const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const load = (service: unknown, ha: unknown = HA) =>
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      const path = new URL(request.url).searchParams.get('path')
      return HttpResponse.json({ data: path === 'service' ? service : path === 'high-availability' ? ha : {} })
    }),
  )

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  statusRequest.mockClear()
  load({ 'conntrack-sync': CONNTRACK_SYNC })
  server.use(
    http.get('/api/high-availability/conntrack-sync/status', () => {
      statusRequest()
      return HttpResponse.json({
        syncInterfaces: ['eth1'],
        failoverMechanism: 'vrrp',
        syncGroup: 'INTERNAL',
        lastTransition: 'no transition yet!',
        expectSyncProtocols: [],
      })
    }),
  )
})

async function open() {
  renderWithProviders(<ConntrackSyncPage />)
  await screen.findByRole('group', { name: 'Conntrack-sync' })
}

describe('ConntrackSyncPage', () => {
  it('shows the settings and the live status', async () => {
    await open()
    expect(choice('VRRP sync group')).toHaveValue('INTERNAL')
    expect(choice('Interface')).toHaveValue('eth1')
    expect(field('Peer address')).toHaveValue('192.0.2.2')
    expect(await screen.findByText('no transition yet!')).toBeInTheDocument()
  })

  it('shows an error message when the configuration fails to load', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<ConntrackSyncPage />)
    expect(await screen.findByText(/failed to load the high availability configuration/i)).toBeInTheDocument()
  })

  it('is switched on in one go', async () => {
    load({})
    await open()
    expect(screen.queryByRole('region', { name: 'Live status' })).not.toBeInTheDocument()
    expect(statusRequest).not.toHaveBeenCalled()

    await click('Switch on Conntrack-sync')
    await click('Queue changes')
    expect(choice('VRRP sync group')).toHaveAccessibleDescription('Choose a sync group.')
    expect(screen.getByText('Add at least one interface.')).toBeInTheDocument()

    await userEvent.selectOptions(choice('VRRP sync group'), 'INTERNAL')
    await click('Add interface')
    await fill(choice('Interface'), 'eth1')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'failover-mechanism', 'vrrp', 'sync-group'], value: 'INTERNAL' },
      { op: 'set', path: [...PATH, 'interface', 'eth1'] },
    ])
    expect(screen.getByText('On')).toBeInTheDocument()
  })

  it('points to the VRRP page without a sync group', async () => {
    load({}, {})
    await open()
    await click('Switch on Conntrack-sync')
    await click('Queue changes')
    expect(choice('VRRP sync group')).toHaveAccessibleDescription('Add a sync group on the VRRP page first.')
  })

  it('can be removed', async () => {
    await open()
    await click('Remove Conntrack-sync')
    await click('Remove')
    expect(queuedOps()).toEqual([{ op: 'delete', path: PATH }])
    expect(screen.getByText('Off')).toBeInTheDocument()
  })

  it('rejects what VyOS rejects', async () => {
    await open()
    await click('Add interface')
    await fill(screen.getAllByRole('combobox', { name: 'Interface' })[1], 'eth2')
    await userEvent.type(choice('Expected connections'), 'all{Enter}ftp{Enter}')
    expect(choice('Expected connections')).toHaveAccessibleDescription("all can't be combined with others.")
    await fill(field('Multicast group'), '10.0.0.1')
    expect(field('Multicast group')).toHaveAccessibleDescription(/enter a multicast address/i)
    await click('Queue changes')
    expect(screen.getAllByRole('textbox', { name: 'Peer address' })[1]).toHaveAccessibleDescription(
      'Enter a peer for every interface or for none.',
    )
    expect(queuedOps()).toEqual([])
  })

  it('changes the settings', async () => {
    await open()
    await userEvent.type(choice('Protocols'), 'udp{Enter}')
    await fill(field('Purge timeout (seconds)'), '120')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Request all connections at startup' }))
    await click('Queue changes')
    await waitFor(() =>
      expect(queuedOps()).toEqual([
        { op: 'set', path: [...PATH, 'accept-protocol'], value: 'udp', additive: true },
        { op: 'set', path: [...PATH, 'startup-resync'] },
        { op: 'set', path: [...PATH, 'purge-timeout'], value: '120' },
      ]),
    )
  })
})

it('has only the settings that the router has', async () => {
  routerHas(['event-listen-queue-size', 'accept-protocol'].map((option) => `service conntrack-sync ${option}`))
  await open()
  expect(field('Event queue (MB)')).toBeInTheDocument()
  expect(screen.queryByRole('textbox', { name: /Purge timeout/ })).not.toBeInTheDocument()
})
