import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { queueChanges, usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import DhcpLeasesPage from './DhcpLeasesPage'

const RANGE = { 'subnet-id': '1', range: { 0: { start: '192.0.2.100', stop: '192.0.2.199' } } }
const PRINTER = { mac: '02:00:00:00:00:AA', 'ip-address': '192.0.2.10' }
const NETWORKS = { LAN: { subnet: { '192.0.2.0/24': { ...RANGE, 'static-mapping': { printer: PRINTER } } } } }
const SUBNET = ['service', 'dhcp-server', 'shared-network-name', 'LAN', 'subnet', '192.0.2.0/24']

const makeLease = (n: number, overrides = {}) => ({
  ipAddress: `192.0.2.${n}`,
  macAddress: `02:00:00:00:00:${n.toString(16).padStart(2, '0')}`,
  state: 'active',
  leaseStart: '2026/11/29 09:51:05',
  leaseEnd: '2026/11/29 10:21:05',
  remaining: '0:24:10',
  pool: 'LAN',
  hostname: `pc${n}`,
  origin: 'local',
  subnet: '192.0.2.0/24',
  ...overrides,
})

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const button = (name: string) => screen.getByRole('button', { name })
const click = (name: string) => userEvent.click(button(name))
const loadConfig = (dhcp?: unknown) =>
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: { 'dhcp-server': dhcp } })))
const loadLeases = (...leases: unknown[]) =>
  server.use(http.get('/api/dhcp/leases', () => HttpResponse.json({ leases })))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  loadConfig({ 'shared-network-name': NETWORKS })
  loadLeases(makeLease(100))
})

describe('DhcpLeasesPage', () => {
  it('has a table for each network, sorted by address', async () => {
    loadLeases(makeLease(3, { pool: 'WIFI' }), makeLease(100), makeLease(20), makeLease(4, { pool: '-', hostname: '-' }))
    renderWithProviders(<DhcpLeasesPage />)
    const lan = within(await screen.findByRole('region', { name: 'LAN (2)' }))
    expect(lan.getAllByRole('row').map((row) => row.textContent)).toEqual([
      expect.stringContaining('Host nameMAC address'),
      expect.stringContaining('192.0.2.20pc20'),
      expect.stringContaining('192.0.2.100pc10002:00:00:00:00:64Active2026/11/29 10:21:050:24:10'),
    ])
    expect(screen.getAllByRole('region').map((region) => within(region).getByRole('heading').textContent)).toEqual([
      'LAN (2)',
      'Unknown network (1)',
      'WIFI (1)',
    ])
  })

  it('shows the vendor below the MAC address, and finds it with the filter', async () => {
    loadLeases(
      makeLease(20, { macAddress: 'b8:27:eb:00:00:01', vendor: 'Raspberry Pi Foundation' }),
      makeLease(21, { vendor: 'Private address' }),
      makeLease(22),
    )
    renderWithProviders(<DhcpLeasesPage />)
    const lan = within(await screen.findByRole('region', { name: 'LAN (3)' }))
    expect(lan.getAllByRole('row').slice(1).map((row) => within(row).getAllByRole('cell')[2].textContent)).toEqual([
      'b8:27:eb:00:00:01Raspberry Pi Foundation',
      '02:00:00:00:00:15Private address',
      '02:00:00:00:00:16',
    ])
    await fill(screen.getByRole('searchbox', { name: 'Filter' }), 'raspberry')
    expect(screen.getAllByRole('row')).toHaveLength(2)
  })

  it('shows an error message when the leases fail', async () => {
    server.use(http.get('/api/dhcp/leases', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<DhcpLeasesPage />)
    expect(await screen.findByText('Failed to load the DHCP leases.')).toBeInTheDocument()
  })

  it('shows the leases also if only the configuration fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<DhcpLeasesPage />)
    expect(await screen.findByText('192.0.2.100')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Failed to load service configuration.')
    expect(button('Make static 192.0.2.100')).toHaveAttribute('aria-disabled', 'true')
  })

  it.each([[undefined], [{ disable: {}, 'shared-network-name': NETWORKS }]])(
    'does not ask for leases if the server is not running: %o',
    async (config) => {
      loadConfig(config)
      server.use(http.get('/api/dhcp/leases', () => HttpResponse.json({ error: 'not running' }, { status: 502 })))
      renderWithProviders(<DhcpLeasesPage />)
      expect(await screen.findByText('The DHCP server is not running.')).toBeInTheDocument()
      expect(screen.getByText('Not running')).toBeInTheDocument()
      expect(screen.queryByRole('table')).not.toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    },
  )

  it('shows only some of thousands of leases, and finds the others', async () => {
    loadLeases(
      ...Array.from({ length: 2000 }, (_, i) =>
        makeLease(0, { ipAddress: `10.0.${i >> 8}.${i & 255}`, hostname: `host${i}`, pool: i % 2 ? 'LAN' : 'WIFI' }),
      ),
    )
    renderWithProviders(<DhcpLeasesPage />)
    expect(await screen.findByRole('heading', { name: 'LAN (1,000)' })).toBeInTheDocument()
    expect(screen.getAllByText('Only the first 100 are shown. Use the filter to find the others.')).toHaveLength(2)
    expect(screen.getAllByRole('row')).toHaveLength(202)
    await fill(screen.getByRole('searchbox', { name: 'Filter' }), 'HOST1999')
    expect(screen.getByText('10.0.7.207')).toBeInTheDocument()
    expect(screen.getAllByRole('row')).toHaveLength(2)
    await fill(screen.getByRole('searchbox', { name: 'Filter' }), 'nothing')
    expect(screen.getByText('No lease matches the filter.')).toBeInTheDocument()
  })

  // The lease could be made static again until the commit.
  it('makes a lease static, and then edits the queued reservation', async () => {
    renderWithProviders(<DhcpLeasesPage />)
    await screen.findByText('192.0.2.100')
    await click('Make static 192.0.2.100')
    expect(screen.getByRole('dialog', { name: 'Make 192.0.2.100 static' })).toBeInTheDocument()
    expect(field('Host name')).toHaveValue('pc100')
    expect(field('MAC address')).toHaveValue('02:00:00:00:00:64')
    expect(field('Address')).toHaveValue('192.0.2.100')
    expect(screen.getByLabelText(/after it renews its lease/)).toBeInTheDocument()
    expect(screen.getByText(/another device may already use it/)).toBeInTheDocument()
    await fill(field('Address'), '192.0.2.10')
    expect(field('Address')).toHaveAccessibleDescription('Already used by printer.')
    await fill(field('Address'), '192.0.2.20')
    expect(screen.queryByText(/another device may already use it/)).not.toBeInTheDocument()
    await click('Queue changes')

    const path = [...SUBNET, 'static-mapping', 'pc100']
    const added = [
      { op: 'set', path: [...path, 'mac'], value: '02:00:00:00:00:64' },
      { op: 'set', path: [...path, 'ip-address'], value: '192.0.2.20' },
    ]
    expect(queuedOps()).toEqual(added)
    expect(screen.queryByRole('button', { name: /make static/i })).not.toBeInTheDocument()
    expect(screen.getByRole('row', { name: /192.0.2.100 Static New/ })).toBeInTheDocument()

    await click('Edit reservation pc100')
    expect(field('Host name')).toHaveAttribute('readonly')
    await fill(field('Address'), '192.0.2.21')
    await click('Queue changes')
    expect(queuedOps()).toEqual([...added, { op: 'set', path: [...path, 'ip-address'], value: '192.0.2.21' }])
  })

  it('recognizes a static lease by its MAC address in any case', async () => {
    loadLeases(makeLease(10, { macAddress: '02:00:00:00:00:aa' }))
    renderWithProviders(<DhcpLeasesPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Edit reservation printer' }))
    expect(field('Address')).toHaveValue('192.0.2.10')
  })

  it('leaves a reservation alone that is queued for deletion', async () => {
    loadLeases(makeLease(10, { macAddress: '02:00:00:00:00:aa' }))
    queueChanges([{ op: 'delete', path: [...SUBNET, 'static-mapping', 'printer'] }], { kind: 'deleted', text: 'printer' })
    renderWithProviders(<DhcpLeasesPage />)
    const row = await screen.findByRole('row', { name: /192.0.2.10 Static To be deleted/ })
    expect(within(row).queryByRole('button')).not.toBeInTheDocument()
  })

  it.each(['the subnet is unknown', 'the network is queued for deletion'])(
    'cannot make a lease static if %s',
    async (reason) => {
      if (reason.includes('deletion')) {
        queueChanges([{ op: 'delete', path: SUBNET.slice(0, 4) }], { kind: 'deleted', text: 'LAN' })
      } else {
        loadLeases(makeLease(100, { subnet: undefined }))
      }
      renderWithProviders(<DhcpLeasesPage />)
      await screen.findByText('192.0.2.100')
      expect(button('Make static 192.0.2.100')).toHaveAttribute('aria-disabled', 'true')
      await click('Make static 192.0.2.100')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    },
  )
})
