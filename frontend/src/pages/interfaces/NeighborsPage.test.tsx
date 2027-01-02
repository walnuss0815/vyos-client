import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import NeighborsPage from './NeighborsPage'

const neighbor = (address: string, state = 'REACHABLE', overrides = {}) => ({
  address,
  interface: 'eth1',
  macAddress: '52:54:00:00:02:01',
  state,
  ...overrides,
})
const load = (family: 'ipv4' | 'ipv6', ...neighbors: unknown[]) =>
  server.use(http.get(`/api/neighbors/${family}`, () => HttpResponse.json({ neighbors })))
const fail = (family: 'ipv4' | 'ipv6') =>
  server.use(http.get(`/api/neighbors/${family}`, () => HttpResponse.json({ error: 'x' }, { status: 502 })))
const rows = () =>
  within(screen.getByRole('region', { name: 'Neighbors' }))
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell').slice(0, 4).map((cell) => cell.textContent).join(' '))
// A filter is only there for a long list.
const fillers = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => neighbor(`${prefix}.${i}`))
const filter = () => screen.getByRole('searchbox', { name: 'Filter' })

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
})

it('lists the neighbors of both families by address, with states in plain words', async () => {
  load(
    'ipv4',
    neighbor('192.0.2.100', 'STALE'),
    neighbor('192.0.2.20', 'FAILED', { macAddress: '' }),
    neighbor('172.20.0.2', 'NEW', { interface: 'pod-web' }),
  )
  load('ipv6', neighbor('fe80::1', 'PROBE', { interface: 'eth2' }), neighbor('fe80::1'), neighbor('2001:db8::1', 'STALE, PERMANENT'))
  renderWithProviders(<NeighborsPage />)
  await waitFor(() => expect(rows()).toHaveLength(6))
  expect(rows()).toEqual([
    '172.20.0.2 pod-web 52:54:00:00:02:01 Unknown',
    '192.0.2.20 eth1  No answer',
    '192.0.2.100 eth1 52:54:00:00:02:01 Idle',
    '2001:db8::1 eth1 52:54:00:00:02:01 Idle',
    'fe80::1 eth1 52:54:00:00:02:01 Reachable',
    'fe80::1 eth2 52:54:00:00:02:01 Checking',
  ])
})

it('shows the first 200, and finds the others by address, MAC address or interface', async () => {
  load(
    'ipv4',
    ...Array.from({ length: 300 }, (_, i) => neighbor(`10.0.${i >> 8}.${i & 255}`)),
    neighbor('10.9.0.1', 'REACHABLE', { macAddress: '02:00:00:00:00:AA', interface: 'wg0' }),
  )
  renderWithProviders(<NeighborsPage />)
  await screen.findByText('Only the first 200 of 301 are shown. Use the filter to find the others.')
  expect(rows()).toHaveLength(200)
  for (const text of ['10.9.', '00:aa', 'WG0']) {
    await fill(filter(), text)
    expect(rows()).toEqual(['10.9.0.1 wg0 02:00:00:00:00:AA Reachable'])
  }
  await fill(filter(), 'nothing')
  expect(screen.getByText('Nothing matches the filter.')).toBeInTheDocument()
})

it('shows the vendor below the MAC address as text, and finds it with the filter', async () => {
  load(
    'ipv4',
    neighbor('192.0.2.1', 'REACHABLE', { macAddress: 'b8:27:eb:00:00:01', vendor: 'Raspberry <b>Pi</b>' }),
    neighbor('192.0.2.2', 'REACHABLE', { vendor: 'Private address' }),
    neighbor('192.0.2.3'),
    neighbor('192.0.2.4', 'FAILED', { macAddress: '' }),
    ...fillers('198.51.100', 8),
  )
  renderWithProviders(<NeighborsPage />)
  await waitFor(() => expect(rows()).toHaveLength(12))
  expect(rows().slice(0, 4)).toEqual([
    '192.0.2.1 eth1 b8:27:eb:00:00:01Raspberry <b>Pi</b> Reachable',
    '192.0.2.2 eth1 52:54:00:00:02:01Private address Reachable',
    '192.0.2.3 eth1 52:54:00:00:02:01 Reachable',
    '192.0.2.4 eth1  No answer',
  ])
  expect(document.querySelector('b')).toBeNull()
  await fill(filter(), 'raspberry')
  expect(rows()).toEqual(['192.0.2.1 eth1 b8:27:eb:00:00:01Raspberry <b>Pi</b> Reachable'])
  await fill(filter(), 'private')
  expect(rows()).toEqual(['192.0.2.2 eth1 52:54:00:00:02:01Private address Reachable'])
})

it.each([
  ['ipv4', 'IPv4', '2001:db8::1'],
  ['ipv6', 'IPv6', '192.0.2.1'],
] as const)('still shows the other half if %s fails', async (family, name, other) => {
  load(family === 'ipv4' ? 'ipv6' : 'ipv4', neighbor(other))
  fail(family)
  renderWithProviders(<NeighborsPage />)
  expect(await screen.findByText(other)).toBeInTheDocument()
  expect(await screen.findByRole('alert')).toHaveTextContent(`Failed to load the ${name} neighbors.`)
})

it('shows no empty table if both fail', async () => {
  fail('ipv4')
  fail('ipv6')
  renderWithProviders(<NeighborsPage />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load the neighbors.')
  expect(screen.queryByRole('region', { name: 'Neighbors' })).not.toBeInTheDocument()
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
})

describe('devices behind bridge ports', () => {
  const loadInterfaces = (...names: string[]) =>
    server.use(
      http.get('/api/interfaces', () =>
        HttpResponse.json({ interfaces: names.map((name) => ({ name, addresses: [] })) }),
      ),
    )
  const section = () => screen.findByRole('region', { name: 'Devices behind bridge ports' })

  it('lists them if there is a bridge', async () => {
    loadInterfaces('eth1', 'br0')
    server.use(
      http.get('/api/bridges/macs', () =>
        HttpResponse.json({
          macs: [
            { macAddress: '52:54:00:00:02:02', port: 'eth2', bridge: 'br0' },
            { macAddress: '52:54:00:00:02:01', port: 'eth1', bridge: 'br0' },
            ...Array.from({ length: 10 }, (_, i) => ({ macAddress: `52:54:00:00:03:${10 + i}`, port: 'eth3', bridge: 'br0' })),
          ],
        }),
      ),
    )
    renderWithProviders(<NeighborsPage />)
    const devices = within(await section())
    const shown = () => devices.getAllByRole('row').slice(1).map((row) => row.textContent)
    await waitFor(() => expect(shown()).toHaveLength(12))
    expect(shown().slice(0, 2)).toEqual(['52:54:00:00:02:01eth1br0', '52:54:00:00:02:02eth2br0'])
    await fill(devices.getByRole('searchbox', { name: 'Filter' }), 'eth2')
    expect(shown()).toEqual(['52:54:00:00:02:02eth2br0'])
  })

  it('shows the vendor of a device, and finds it', async () => {
    loadInterfaces('br0')
    server.use(
      http.get('/api/bridges/macs', () =>
        HttpResponse.json({
          macs: [
            { macAddress: 'b8:27:eb:00:00:01', vendor: 'Raspberry Pi Foundation', port: 'eth1', bridge: 'br0' },
            { macAddress: '52:54:00:00:02:02', port: 'eth2', bridge: 'br0' },
            ...Array.from({ length: 10 }, (_, i) => ({ macAddress: `52:54:00:00:03:${10 + i}`, port: 'eth3', bridge: 'br0' })),
          ],
        }),
      ),
    )
    renderWithProviders(<NeighborsPage />)
    const devices = within(await section())
    const shown = () => devices.getAllByRole('row').slice(1).map((row) => row.textContent)
    await waitFor(() => expect(shown()).toHaveLength(12))
    expect([shown()[0], shown().at(-1)]).toEqual(['52:54:00:00:02:02eth2br0', 'b8:27:eb:00:00:01Raspberry Pi Foundationeth1br0'])
    await fill(devices.getByRole('searchbox', { name: 'Filter' }), 'raspberry')
    expect(shown()).toEqual(['b8:27:eb:00:00:01Raspberry Pi Foundationeth1br0'])
  })

  it('is not there without one, also not for networks of containers', async () => {
    let requested = false
    server.use(
      http.get('/api/bridges/macs', () => {
        requested = true
        return HttpResponse.json({ macs: [] })
      }),
    )
    loadInterfaces('eth1', 'br0.70', 'pod-web')
    load('ipv4', neighbor('192.0.2.1'))
    renderWithProviders(<NeighborsPage />)
    await screen.findByText('192.0.2.1')
    expect(screen.queryByText('Devices behind bridge ports')).not.toBeInTheDocument()
    expect(requested).toBe(false)
  })

  it('leaves the neighbors usable if it fails', async () => {
    loadInterfaces('br0')
    load('ipv4', neighbor('192.0.2.1'))
    server.use(http.get('/api/bridges/macs', () => HttpResponse.json({ error: 'x' }, { status: 502 })))
    renderWithProviders(<NeighborsPage />)
    expect(await within(await section()).findByRole('alert')).toHaveTextContent('Failed to load the devices')
    expect(await screen.findByText('192.0.2.1')).toBeInTheDocument()
  })
})

describe('fixed entries', () => {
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

  it('takes over a live neighbor, and warns about the own device', async () => {
    renderWithProviders(<NeighborsPage />)
    await screen.findByRole('button', { name: 'Make fixed 192.0.2.50 on eth1' })
    // Not without a MAC address, for IPv6, or twice.
    expect(screen.getAllByRole('button', { name: /^Make fixed/ })).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Edit 192.0.2.10 on eth1' })).toBeInTheDocument()

    await click('Make fixed 192.0.2.50 on eth1')
    expect(field('MAC address')).toHaveValue(MAC)
    expect(await screen.findByText(/address of your own device/)).toBeInTheDocument()
    await fill(field('Description'), 'Desktop')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('arp', 'interface', 'eth1', 'address', '192.0.2.50', 'mac'), value: MAC },
      { op: 'set', path: path('arp', 'interface', 'eth1', 'address', '192.0.2.50', 'description'), value: 'Desktop' },
    ])
    expect(rowsOf('Neighbors')[3]).toMatch(/^192\.0\.2\.50New/)

    await click('Make fixed 192.0.2.1 on eth1')
    expect(await screen.findByText(/gateway of the default route/)).toBeInTheDocument()
  })

  it('does not offer to take over what a routing protocol has fixed', async () => {
    load('ipv4', neighbor('169.254.0.1', 'PERMANENT'), neighbor('192.0.2.10', 'PERMANENT'))
    renderWithProviders(<NeighborsPage />)
    await screen.findByText('Set by VyOS')
    expect(rows()[0]).toBe('169.254.0.1Set by VyOS eth1 52:54:00:00:02:01 Fixed')
    expect(rows()[1]).toBe('192.0.2.10 eth1 52:54:00:00:02:01 Fixed')
    expect(screen.queryByRole('button', { name: /^Make fixed/ })).not.toBeInTheDocument()
  })

  it('says if it is not known what the access depends on', async () => {
    server.use(http.get('/api/access-addresses', () => HttpResponse.json({ error: 'x' }, { status: 502 })))
    renderWithProviders(<NeighborsPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Make fixed 192.0.2.50 on eth1' }))
    expect(await screen.findByText(/Failed to check whether your access depends on this address/)).toBeInTheDocument()
  })
})
