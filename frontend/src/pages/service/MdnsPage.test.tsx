import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { describeEntry } from '../../lib/describeChanges'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import MdnsPage from './MdnsPage'

const MDNS = { mdns: { repeater: { interface: ['eth0', 'eth1'], 'ip-version': 'ipv4', 'vrrp-disable': {} } } }
const PATH = ['service', 'mdns', 'repeater']

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const load = (data: unknown) => server.use(http.get('/api/config/tree', () => HttpResponse.json({ data })))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load(MDNS)
})

async function open() {
  renderWithProviders(<MdnsPage />)
  await screen.findByRole('group', { name: 'mDNS repeater' })
}

describe('MdnsPage', () => {
  it('shows the settings', async () => {
    await open()
    expect(screen.getByText('On')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove eth0' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove eth1' })).toBeInTheDocument()
    expect(choice('IP version')).toHaveValue('ipv4')
    expect(screen.getByRole('checkbox', { name: 'Only on the active VRRP router' })).toBeChecked()
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<MdnsPage />)
    expect(await screen.findByText(/failed to load service configuration/i)).toBeInTheDocument()
  })

  it('needs two interfaces to be switched on', async () => {
    load({})
    await open()
    expect(screen.getByText('Off')).toBeInTheDocument()
    await click('Switch on mDNS repeater')
    await waitFor(() => expect(choice('Interfaces')).toHaveFocus())
    await userEvent.type(choice('Interfaces'), 'eth1')
    await click('Queue changes')
    expect(choice('Interfaces')).toHaveAccessibleDescription('Enter at least two interfaces.')
    expect(queuedOps()).toEqual([])

    await userEvent.type(choice('Interfaces'), 'eth2')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'interface'], value: 'eth1', additive: true },
      { op: 'set', path: [...PATH, 'interface'], value: 'eth2', additive: true },
    ])
    expect(describeEntry(usePendingChangesStore.getState().changes)).toEqual({ kind: 'new', text: 'mDNS repeater' })
    expect(screen.getByText('On')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument()
  })

  it('stays off when switching on is cancelled', async () => {
    load({})
    await open()
    await click('Switch on mDNS repeater')
    await click('Cancel')
    expect(screen.queryByRole('button', { name: 'Queue changes' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Switch on mDNS repeater' })).toHaveFocus()
  })

  it('queues changed settings', async () => {
    await open()
    await userEvent.selectOptions(choice('IP version'), '')
    await fill(field('Cache entries'), '70000')
    await userEvent.type(choice('Allowed services'), '_ipp._tcp{Enter}')
    await click('Queue changes')
    expect(field('Cache entries')).toHaveAccessibleDescription('Enter a number from 0 to 65535.')
    await fill(field('Cache entries'), '0')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: [...PATH, 'ip-version'] },
      { op: 'set', path: [...PATH, 'cache-entries'], value: '0' },
      { op: 'set', path: [...PATH, 'allow-service'], value: '_ipp._tcp', additive: true },
    ])
  })

  it('can be paused without losing input', async () => {
    await open()
    await fill(field('Cache entries'), '10')
    await click('Pause mDNS repeater')
    expect(queuedOps()).toEqual([{ op: 'set', path: [...PATH, 'disable'] }])
    expect(screen.getByText('Paused')).toBeInTheDocument()
    expect(field('Cache entries')).toHaveValue('10')
  })
})
