import { screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { renderWithProviders } from '../../test/testUtils'
import OpenvpnStatusPage from './OpenvpnStatusPage'

const load = (openvpn: unknown) =>
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: { openvpn } })))
const cellsOf = (table: HTMLElement) =>
  within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent))

beforeEach(() => usePendingChangesStore.setState({ changes: [] }))

it('shows the tunnels and who is connected, and leads to their settings', async () => {
  load({ vtun0: { mode: 'server' }, vtun1: { mode: 'client', disable: {} }, vtun2: { mode: 'site-to-site' } })
  const live = (name: string) => ({ name, mtu: 1500, operState: 'unknown', adminState: 'up', addresses: [], rxBytes: 2048, txBytes: 0 })
  server.use(
    http.get('/api/interfaces', () => HttpResponse.json({ interfaces: [live('vtun0'), live('vtun2')] })),
    http.get('/api/interfaces/openvpn', () =>
      HttpResponse.json({
        servers: [
          {
            name: 'vtun0',
            clients: [
              {
                name: 'alice',
                address: '10.8.0.2',
                remoteAddress: '192.0.2.7:56302',
                received: '2.2 KB',
                sent: '2.1 KB',
                connectedSince: '2026-12-28 23:57:04',
              },
            ],
          },
        ],
      }),
    ),
  )
  renderWithProviders(<OpenvpnStatusPage />)
  await screen.findByText('alice')
  const [tunnels, clients] = screen.getAllByRole('table')
  expect(cellsOf(tunnels)).toEqual([
    ['vtun0', 'Server', 'Running', '↓ Received 2.00 KB ↑ Sent 0 B', ''],
    ['vtun1Disabled', 'Client', '', '', ''],
    ['vtun2', 'Site-to-site', 'Unknown', '↓ Received 2.00 KB ↑ Sent 0 B', ''],
  ])
  expect(cellsOf(clients)).toEqual([
    ['alice', 'vtun0', '10.8.0.2', '192.0.2.7:56302since 2026-12-28 23:57:04', '↓ Received 2.2 KB ↑ Sent 2.1 KB'],
  ])
  expect(screen.getByRole('link', { name: 'vtun0' })).toHaveAttribute('href', '/interfaces/openvpn')
  expect(screen.getAllByRole('button', { name: 'Refresh' })).toHaveLength(1)
})

it('says when there is no interface', async () => {
  load({})
  renderWithProviders(<OpenvpnStatusPage />)
  expect(await screen.findByText('No OpenVPN interfaces yet.')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Add OpenVPN interface' })).toHaveAttribute('href', '/interfaces/openvpn')
})
