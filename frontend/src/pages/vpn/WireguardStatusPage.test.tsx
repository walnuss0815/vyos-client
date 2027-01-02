import { screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { renderWithProviders } from '../../test/testUtils'
import WireguardStatusPage from './WireguardStatusPage'

const load = (wireguard: unknown) =>
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: { wireguard } })))

beforeEach(() => usePendingChangesStore.setState({ changes: [] }))

it('shows the peers of all interfaces and leads to their settings', async () => {
  load({
    wg0: { peer: { phone: { 'public-key': 'a' }, off: { 'public-key': 'b', disable: {} } } },
    wg1: { peer: { branch: { 'public-key': 'c', address: '192.0.2.7', port: '51820', 'persistent-keepalive': '25' } } },
    wg2: { disable: {}, peer: { other: { 'public-key': 'd' } } },
  })
  server.use(
    http.get('/api/interfaces/wireguard', () =>
      HttpResponse.json({
        interfaces: [
          { name: 'wg0', publicKey: 'x', peers: [{ publicKey: 'a', lastHandshakeSeconds: 7200, received: '1 B', sent: '2 B' }] },
          { name: 'wg1', publicKey: 'y', peers: [{ publicKey: 'c' }] },
          { name: 'wg2', publicKey: 'z', peers: [{ publicKey: 'd' }] },
        ],
      }),
    ),
  )
  renderWithProviders(<WireguardStatusPage />)
  await screen.findByText('Down')
  const rows = screen.getAllByRole('row').slice(1)
  expect(rows.map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent))).toEqual([
    ['branch', 'wg1', 'Down', '', '', ''],
    ['offDisabled', 'wg0', '', '', '', ''],
    ['other', 'wg2', '', '', '', ''],
    ['phone', 'wg0', 'Not connected', '2h ago', '1 B received, 2 B sent', ''],
  ])
  expect(screen.getAllByRole('link', { name: 'wg0' })[0]).toHaveAttribute('href', '/interfaces/wireguard')
  expect(screen.getAllByRole('button', { name: 'Refresh' })).toHaveLength(1)
})

it('says when there is no interface', async () => {
  load({})
  renderWithProviders(<WireguardStatusPage />)
  expect(await screen.findByText('No WireGuard interfaces yet.')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Add WireGuard interface' })).toHaveAttribute('href', '/interfaces/wireguard')
})
