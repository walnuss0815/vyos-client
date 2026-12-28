import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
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
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent).join(' '))
const filter = () => screen.getByRole('searchbox', { name: 'Filter' })

it('lists the neighbors of both families by address, with states in plain words', async () => {
  load(
    'ipv4',
    neighbor('192.0.2.100', 'STALE'),
    neighbor('192.0.2.20', 'FAILED', { macAddress: '' }),
    neighbor('172.20.0.2', 'NEW', { interface: 'pod-web' }),
  )
  load('ipv6', neighbor('fe80::1', 'PROBE', { interface: 'eth2' }), neighbor('fe80::1'), neighbor('2001:db8::1', 'STALE, PERMANENT'))
  renderWithProviders(<NeighborsPage />)
  await screen.findByText('6 neighbors')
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
  await screen.findByText('301 neighbors, only the first 200 are shown. Use the filter to find the others.')
  expect(rows()).toHaveLength(200)
  for (const text of ['10.9.', '00:aa', 'WG0']) {
    await fill(filter(), text)
    expect(rows()).toEqual(['10.9.0.1 wg0 02:00:00:00:00:AA Reachable'])
  }
  expect(screen.getByRole('status')).toHaveTextContent('1 of 301 neighbors')
  await fill(filter(), 'nothing')
  expect(screen.getByText('No neighbor matches the filter.')).toBeInTheDocument()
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
  await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(2))
  expect(screen.queryByRole('table')).not.toBeInTheDocument()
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
          ],
        }),
      ),
    )
    renderWithProviders(<NeighborsPage />)
    const devices = within(await section())
    await devices.findByText('2 devices')
    const shown = () => devices.getAllByRole('row').slice(1).map((row) => row.textContent)
    expect(shown()).toEqual(['52:54:00:00:02:01eth1br0', '52:54:00:00:02:02eth2br0'])
    await fill(devices.getByRole('searchbox', { name: 'Filter' }), 'eth2')
    expect(shown()).toEqual(['52:54:00:00:02:02eth2br0'])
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
