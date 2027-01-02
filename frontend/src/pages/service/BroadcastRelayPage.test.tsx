import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import BroadcastRelayPage from './BroadcastRelayPage'

const SERVICE = {
  'broadcast-relay': {
    id: {
      2: { description: 'WoL', port: '9', interface: ['eth0', 'eth1'] },
      10: { port: '6112', interface: ['eth1', 'eth2'], address: '192.0.2.1', disable: {} },
    },
  },
}
const PATH = ['service', 'broadcast-relay']

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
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
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load(SERVICE)
})

describe('BroadcastRelayPage', () => {
  it('lists the relays by number', async () => {
    renderWithProviders(<BroadcastRelayPage />)
    await screen.findByText('WoL')
    const [, ...rows] = screen.getAllByRole('row')
    expect(rows[0]).toHaveTextContent('2WoL9eth0, eth1of the sender')
    expect(rows[1]).toHaveTextContent('10Disabled6112eth1, eth2192.0.2.1')
  })

  it('disables and enables a relay without its form', async () => {
    renderWithProviders(<BroadcastRelayPage />)
    await screen.findByText('WoL')
    await click('Disable broadcast relay 2')
    await click('Enable broadcast relay 10')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'id', '2', 'disable'] },
      { op: 'delete', path: [...PATH, 'id', '10', 'disable'] },
    ])
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<BroadcastRelayPage />)
    expect(await screen.findByText(/failed to load service configuration/i)).toBeInTheDocument()
  })

  it('needs a relay to be switched on', async () => {
    load({})
    renderWithProviders(<BroadcastRelayPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Switch on Broadcast relay' }))
    expect(field('Number')).toHaveValue('1')
    await click('Queue changes')
    expect(choice('Interfaces')).toHaveAccessibleDescription('Enter at least two interfaces.')
    expect(field('UDP port')).toHaveAccessibleDescription('Enter a port.')

    await userEvent.type(choice('Interfaces'), 'eth0,eth1,')
    await fill(field('UDP port'), '9')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'id', '1', 'port'], value: '9' },
      { op: 'set', path: [...PATH, 'id', '1', 'interface'], value: 'eth0', additive: true },
      { op: 'set', path: [...PATH, 'id', '1', 'interface'], value: 'eth1', additive: true },
    ])
    expect(row(/1 New 9 eth0, eth1/)).toBeInTheDocument()
  })

  it('suggests the next number, also after a queued relay', async () => {
    renderWithProviders(<BroadcastRelayPage />)
    await screen.findByText('WoL')
    await click('Add relay')
    expect(field('Number')).toHaveValue('11')
    await fill(field('Number'), '2')
    expect(field('Number')).toHaveAccessibleDescription('2 already exists. Enter another one.')
    await fill(field('Number'), '100')
    expect(field('Number')).toHaveAccessibleDescription('Enter a number from 1 to 99.')
  })

  it('changes a relay, and pauses the service', async () => {
    renderWithProviders(<BroadcastRelayPage />)
    await screen.findByText('WoL')
    await click('Edit broadcast relay 10')
    await check('Disable this relay')
    await click('Queue changes')
    await click('Pause Broadcast relay')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: [...PATH, 'id', '10', 'disable'] },
      { op: 'set', path: [...PATH, 'disable'] },
    ])
  })

  it('removes the service with the last relay', async () => {
    renderWithProviders(<BroadcastRelayPage />)
    await screen.findByText('WoL')
    await click('Delete broadcast relay 2')
    await click('Delete broadcast relay 10')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: [...PATH, 'id', '2'] },
      { op: 'delete', path: PATH },
    ])
    await click('Restore Broadcast relay')
    expect(queuedOps()).toEqual([{ op: 'delete', path: [...PATH, 'id', '2'] }])
  })
})
