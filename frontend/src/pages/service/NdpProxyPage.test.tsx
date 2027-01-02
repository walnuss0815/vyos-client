import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import NdpProxyPage from './NdpProxyPage'

const SERVICE = {
  'ndp-proxy': {
    interface: {
      eth0: { prefix: { '2001:db8::/64': { mode: 'interface', interface: 'eth1' }, '2001:db8:1::1': {} } },
      eth2: { disable: {} },
    },
  },
}
const PATH = ['service', 'ndp-proxy']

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
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load(SERVICE)
})

const prefix = (n: number) => within(screen.getByRole('group', { name: `prefix ${n}` }))

async function open() {
  renderWithProviders(<NdpProxyPage />)
  await screen.findByText('eth0')
}

describe('NdpProxyPage', () => {
  it('disables and enables an interface without its form', async () => {
    await open()
    await click('Disable NDP proxy interface eth0')
    await click('Enable NDP proxy interface eth2')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'interface', 'eth0', 'disable'] },
      { op: 'delete', path: [...PATH, 'interface', 'eth2', 'disable'] },
    ])
  })

  it('lists the interfaces with their prefixes', async () => {
    await open()
    expect(row(/eth0 2001:db8::\/64 \(through eth1\), 2001:db8:1::1/)).toBeInTheDocument()
    expect(row(/eth2 Disabled nothing/)).toBeInTheDocument()
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<NdpProxyPage />)
    expect(await screen.findByText(/failed to load service configuration/i)).toBeInTheDocument()
  })

  it('adds an interface, and asks for the target of the mode "interface"', async () => {
    await open()
    await click('Add interface')
    await fill(choice('Interface'), 'eth3')
    await click('Add prefix')
    await fill(prefix(1).getByRole('textbox', { name: 'Prefix' }), '2001:db8:2::/64')
    await userEvent.selectOptions(prefix(1).getByRole('combobox', { name: 'Mode' }), 'interface')
    await queueDrawer()
    expect(choice('Ask on')).toHaveAccessibleDescription('Enter an interface.')
    await fill(choice('Ask on'), 'eth1')
    await queueDrawer()
    const path = [...PATH, 'interface', 'eth3']
    expect(queuedOps()).toEqual([
      { op: 'set', path },
      { op: 'set', path: [...path, 'prefix', '2001:db8:2::/64', 'mode'], value: 'interface' },
      { op: 'set', path: [...path, 'prefix', '2001:db8:2::/64', 'interface'], value: 'eth1' },
    ])
  })

  it('changes an interface and the settings', async () => {
    await open()
    await click('Edit NDP proxy interface eth0')
    await userEvent.selectOptions(prefix(1).getByRole('combobox', { name: 'Mode' }), '')
    await queueDrawer()
    await fill(field('Read routes every (milliseconds)'), '20000')
    await click('Queue changes')
    const path = [...PATH, 'interface', 'eth0', 'prefix', '2001:db8::/64']
    expect(queuedOps()).toEqual([
      { op: 'delete', path: [...path, 'mode'] },
      { op: 'delete', path: [...path, 'interface'] },
      { op: 'set', path: [...PATH, 'route-refresh'], value: '20000' },
    ])
  })

  it('deletes the service with the last interface', async () => {
    await open()
    await click('Delete NDP proxy interface eth0')
    await click('Delete NDP proxy interface eth2')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: [...PATH, 'interface', 'eth0'] },
      { op: 'delete', path: PATH },
    ])
  })
})
