import { screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import FixedNeighborsPage from './FixedNeighborsPage'

const neighbor = (address: string, state = 'REACHABLE', overrides = {}) => ({
  address,
  interface: 'eth1',
  macAddress: '52:54:00:00:02:01',
  state,
  ...overrides,
})
const load = (family: 'ipv4' | 'ipv6', ...neighbors: unknown[]) =>
  server.use(http.get(`/api/neighbors/${family}`, () => HttpResponse.json({ neighbors })))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
})

describe('fixed neighbors', () => {
  const MAC = '52:54:00:00:02:01'
  const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
  const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
  const field = (name: string) => within(screen.getByRole('dialog')).getByLabelText(new RegExp(`^${name}`))
  const rowsOf = (name: string) =>
    within(screen.getByRole('region', { name }))
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.textContent)
  const path = (...rest: string[]) => ['protocols', 'static', ...rest]

  beforeEach(() => {
    load(
      'ipv4',
      neighbor('192.0.2.1'),
      neighbor('192.0.2.2', 'FAILED', { macAddress: '' }),
      neighbor('192.0.2.10', 'PERMANENT'),
      neighbor('192.0.2.50'),
    )
    load('ipv6', neighbor('2001:db8::7'))
    server.use(
      http.get('/api/access-addresses', () => HttpResponse.json({ client: '192.0.2.50', clientRoute: '', clientGateways: [], gateways: ['192.0.2.1'], incomplete: false })),
      http.get('/api/config/tree', ({ request }) =>
        HttpResponse.json({
          data:
            new URL(request.url).searchParams.get('path') === 'protocols'
              ? {
                  static: {
                    arp: {
                      interface: {
                        eth1: { address: { '192.0.2.10': { mac: MAC, description: 'NAS' }, '192.0.2.11': { mac: MAC } } },
                      },
                    },
                    'neighbor-proxy': { nd: { '2001:db8::60': { interface: 'eth1' } } },
                  },
                }
              : {},
        }),
      ),
    )
  })

  it('says which entries the router does not use', async () => {
    renderWithProviders(<FixedNeighborsPage />)
    await screen.findByText('Not active')
    expect(rowsOf('Fixed ARP entries')).toEqual([`192.0.2.10eth1${MAC}NAS`, `192.0.2.11Not activeeth1${MAC}`])
    expect(rowsOf('Neighbor proxy')).toEqual(['2001:db8::60eth1'])
  })

  it('says that VyOS goes on answering for the last IPv4 address', async () => {
    usePendingChangesStore.getState().add({
      op: { op: 'set', path: path('neighbor-proxy', 'arp', '192.0.2.60', 'interface'), value: 'eth1' },
      label: '',
    })
    const { unmount } = renderWithProviders(<FixedNeighborsPage />)
    // It isn't on the router yet.
    await userEvent.click(await screen.findByRole('button', { name: 'Delete neighbor proxy 192.0.2.60' }))
    expect(queuedOps()).toEqual([])
    unmount()

    const proxies = { arp: { '192.0.2.60': { interface: 'eth1' } }, nd: { '2001:db8::60': { interface: 'eth1' } } }
    server.use(
      http.get('/api/config/tree', () => HttpResponse.json({ data: { static: { 'neighbor-proxy': proxies } } })),
    )
    renderWithProviders(<FixedNeighborsPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete neighbor proxy 192.0.2.60' }))
    expect(await screen.findByText(/VyOS goes on answering for it/)).toBeInTheDocument()
    await click('Cancel')
    await click('Delete neighbor proxy 2001:db8::60')
    expect(queuedOps()).toHaveLength(1)
  })

  it('checks a new entry and deletes others', async () => {
    renderWithProviders(<FixedNeighborsPage />)
    await screen.findByText('Not active')
    await click('Add fixed ARP entry')
    await click('Queue changes')
    expect(field('Address')).toHaveAccessibleDescription('Enter an address.')
    await fill(field('Address'), '192.0.2.10')
    await fill(screen.getByRole('combobox', { name: 'Interface' }), 'eth1')
    expect(field('Address')).toHaveAccessibleDescription('192.0.2.10 already has a fixed entry on eth1.')
    await fill(field('Address'), '2001:db8::1')
    expect(field('Address')).toHaveAccessibleDescription('Enter an IPv4 address.')
    await fill(field('MAC address'), '02:00')
    expect(field('MAC address')).toHaveAccessibleDescription(/Enter an address like/)
    expect(queuedOps()).toEqual([])
    await click('Close')
    await click('Discard')

    await click('Delete fixed ARP entry 192.0.2.10 on eth1')
    await click('Delete fixed ARP entry 192.0.2.11 on eth1')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: path('arp', 'interface', 'eth1', 'address', '192.0.2.10') },
      { op: 'delete', path: path('arp', 'interface', 'eth1', 'address', '192.0.2.11') },
    ])
    await click('Restore fixed ARP entry 192.0.2.11 on eth1')
    expect(queuedOps()).toHaveLength(1)
  })

  it('adds an address that the router answers for', async () => {
    renderWithProviders(<FixedNeighborsPage />)
    await screen.findByText('Not active')
    await click('Add neighbor proxy')
    await fill(field('Address'), '2001:DB8:0::7')
    await fill(within(screen.getByRole('dialog')).getByRole('combobox', { name: 'Answer on' }), 'eth1')
    await userEvent.keyboard('{Enter}')
    expect(screen.getByText(/A device on eth1 has the address/)).toBeInTheDocument()
    await fill(field('Address'), '192.0.2.60')
    expect(screen.queryByText(/A device on eth1 has the address/)).not.toBeInTheDocument()
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('neighbor-proxy', 'arp', '192.0.2.60', 'interface'), value: 'eth1', additive: true },
    ])
  })
})

it('says that the entries can not be marked if the IPv4 neighbors fail to load', async () => {
  server.use(http.get('/api/neighbors/ipv4', () => HttpResponse.json({ error: 'x' }, { status: 502 })))
  server.use(
    http.get('/api/config/tree', () =>
      HttpResponse.json({ data: { static: { arp: { interface: { eth1: { address: { '192.0.2.11': { mac: '52:54:00:00:02:01' } } } } } } } }),
    ),
  )
  renderWithProviders(<FixedNeighborsPage />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load the IPv4 neighbors, so it is not known which entries are in use.')
  expect(screen.getByText('192.0.2.11')).toBeInTheDocument()
  expect(screen.queryByText('Not active')).not.toBeInTheDocument()
})
