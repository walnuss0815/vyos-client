import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import LldpPage from './LldpPage'

const SERVICE = {
  lldp: {
    interface: {
      all: { mode: 'disable' },
      eth0: { location: { 'coordinate-based': { latitude: '52.5N', longitude: '13.4E' } } },
    },
    'legacy-protocols': { cdp: {} },
  },
}
const PATH = ['service', 'lldp']

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const check = (name: string) => userEvent.click(screen.getByRole('checkbox', { name }))
const drawer = () => within(screen.getByRole('dialog'))
const queueDrawer = () => userEvent.click(drawer().getByRole('button', { name: 'Queue changes' }))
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

async function open() {
  renderWithProviders(<LldpPage />)
  await screen.findByText('eth0')
}

describe('LldpPage', () => {
  it('lists the interfaces and shows the settings', async () => {
    await open()
    expect(row(/all Disabled none/)).toBeInTheDocument()
    expect(row(/eth0 send and receive 52\.5N 13\.4E/)).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'CDP (Cisco)' })).toBeChecked()
    // VyOS rejects it without SNMP.
    expect(screen.queryByRole('checkbox', { name: 'Offer the neighbors over SNMP' })).not.toBeInTheDocument()
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<LldpPage />)
    expect(await screen.findByText(/failed to load service configuration/i)).toBeInTheDocument()
  })

  it('adds an interface, with both coordinates or none', async () => {
    await open()
    await click('Add interface')
    await fill(choice('Interface'), 'eth1')
    await click('Position')
    await fill(field('Latitude'), '48.1N')
    await queueDrawer()
    expect(field('Longitude')).toHaveAccessibleDescription('Enter a value like 13.377704E.')
    await fill(field('Longitude'), '11.5E')
    await queueDrawer()
    const position = [...PATH, 'interface', 'eth1', 'location', 'coordinate-based']
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'interface', 'eth1'] },
      { op: 'set', path: [...position, 'latitude'], value: '48.1N' },
      { op: 'set', path: [...position, 'longitude'], value: '11.5E' },
    ])
  })

  it('disables an interface with the mode, and asks only if that replaces tx or rx', async () => {
    load({ lldp: { interface: { ...SERVICE.lldp.interface, eth1: { mode: 'tx' } } } })
    renderWithProviders(<LldpPage />)
    await screen.findByText('eth0')
    await click('Disable LLDP interface eth0')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(queuedOps()).toEqual([{ op: 'set', path: [...PATH, 'interface', 'eth0', 'mode'], value: 'disable' }])
    usePendingChangesStore.setState({ changes: [] })

    await click('Disable LLDP interface eth1')
    expect(screen.getByRole('dialog', { name: 'Disable LLDP interface eth1?' })).toHaveTextContent(
      'Disabling replaces the mode tx',
    )
    expect(queuedOps()).toEqual([])
    await click('Disable')
    expect(queuedOps()).toEqual([{ op: 'set', path: [...PATH, 'interface', 'eth1', 'mode'], value: 'disable' }])
    usePendingChangesStore.setState({ changes: [] })

    // Enabling needs no question: it deletes the mode.
    await click('Enable LLDP interface all')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(queuedOps()).toEqual([{ op: 'delete', path: [...PATH, 'interface', 'all', 'mode'] }])
  })

  it('changes and deletes interfaces', async () => {
    await open()
    await click('Edit LLDP interface eth0')
    await userEvent.selectOptions(choice('Mode'), 'tx')
    await queueDrawer()
    await click('Delete LLDP interface all')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'interface', 'eth0', 'mode'], value: 'tx' },
      { op: 'delete', path: [...PATH, 'interface', 'all'] },
    ])
  })

  it('offers the neighbors over SNMP only while that is on', async () => {
    load({ ...SERVICE, snmp: {} })
    await open()
    await check('Offer the neighbors over SNMP')
    await check('CDP (Cisco)')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'snmp'] },
      { op: 'delete', path: [...PATH, 'legacy-protocols', 'cdp'] },
    ])
  })

  it('shows the neighbors', async () => {
    server.use(
      http.get('/api/service/lldp/neighbors', () =>
        HttpResponse.json({
          neighbors: [{ device: 'switch1', localPort: 'eth1', remotePort: 'Gi1/0/24', platform: 'ExampleOS 12' }],
        }),
      ),
    )
    await open()
    expect(await screen.findByRole('row', { name: 'switch1 eth1 Gi1/0/24 ExampleOS 12' })).toBeInTheDocument()
  })

  it('shows that there are none', async () => {
    await open()
    expect(await screen.findByText('No neighbors found.')).toBeInTheDocument()
  })
})
