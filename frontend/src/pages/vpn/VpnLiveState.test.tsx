import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import type { ComponentType } from 'react'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { queueChanges } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { renderWithProviders } from '../../test/testUtils'
import IpsecPeerPage from './IpsecPeerPage'
import IpsecRemoteAccessPage from './IpsecRemoteAccessPage'
import IpsecSiteToSitePage from './IpsecSiteToSitePage'
import L2tpPage from './L2tpPage'
import OpenconnectPage from './OpenconnectPage'
import PptpPage from './PptpPage'
import SstpPage from './SstpPage'
import { loadVpn, resetQueue } from './vpnTestUtils'

const tunnel = (n: number) => ({
  local: { prefix: `192.168.${n}.0/24` },
  remote: { prefix: `10.0.${n}.0/24` },
})
const PEERS = {
  branch: { 'remote-address': '192.0.2.2', tunnel: { 1: tunnel(1), 2: tunnel(2), 3: { ...tunnel(3), disable: {} } } },
  guest: { 'remote-address': 'any', 'connection-type': 'none', tunnel: { 1: tunnel(1) } },
  lost: { 'remote-address': '192.0.2.4', vti: { bind: 'vti0' } },
  off: { 'remote-address': '192.0.2.5', disable: {}, tunnel: { 1: tunnel(1) } },
}
const withPeers = (peer: unknown) => ({ ipsec: { 'site-to-site': { peer } } })
const TUNNELS = [
  { name: 'branch-tunnel-1', state: 'up', upFor: '5m2s', received: '1K', sent: '3M' },
  { name: 'branch-tunnel-2', state: 'down' },
  { name: 'guest-tunnel-1', state: 'down' },
  { name: 'lost-vti', state: 'down' },
]
const ALICE = {
  name: 'alice',
  address: '10.9.0.1',
  remoteAddress: '192.0.2.61',
  connectedFor: '00:01:01',
  received: '227 B',
  sent: '55 B',
}

let requests: string[]

/** Answers the live state, and notes what was asked for. */
function answer(path: string, body: Parameters<typeof HttpResponse.json>[0], status = 200) {
  server.use(
    http.get(path, ({ request }) => {
      requests.push(new URL(request.url).pathname)
      return HttpResponse.json(body, { status })
    }),
  )
}

beforeEach(() => {
  resetQueue()
  requests = []
  answer('/api/vpn/ipsec/tunnels', { tunnels: TUNNELS })
  answer('/api/vpn/users/:server', { running: true, users: [ALICE] })
})

describe('site-to-site', () => {
  function open(route = '') {
    renderWithProviders(
      <Routes>
        <Route path="/vpn/ipsec-site-to-site" element={<IpsecSiteToSitePage />} />
        <Route path="/vpn/ipsec-site-to-site/:name" element={<IpsecPeerPage />} />
      </Routes>,
      { route: `/vpn/ipsec-site-to-site${route}` },
    )
  }
  const stateIn = (name: string) => {
    const row = screen.getByRole('link', { name }).closest('tr')!
    return within(row).getAllByRole('cell')[1].textContent
  }

  it('shows the state in the list, but none for disabled and queued peers', async () => {
    loadVpn(withPeers(PEERS))
    queueChanges(
      [{ op: 'set', path: ['vpn', 'ipsec', 'site-to-site', 'peer', 'new', 'tunnel', '1', 'priority'], value: '1' }],
      { kind: 'new', text: 'IPsec peer new' },
    )
    open()
    expect(await screen.findByText('Partly connected')).toBeInTheDocument()
    expect(['branch', 'guest', 'lost', 'off', 'new'].map(stateIn)).toEqual([
      'Partly connected',
      'Not connected',
      'Down',
      '',
      '',
    ])
  })

  it('says unknown if VyOS answers with something else', async () => {
    loadVpn(withPeers(PEERS))
    answer('/api/vpn/ipsec/tunnels', { tunnels: [] })
    open()
    expect(await screen.findAllByText('Unknown')).toHaveLength(3)
    expect(screen.queryByText('Down')).not.toBeInTheDocument()
  })

  it('keeps the list when the state fails to load', async () => {
    loadVpn(withPeers(PEERS))
    answer('/api/vpn/ipsec/tunnels', { error: 'failed' }, 502)
    open()
    expect(await screen.findByText('Failed to load the state of the tunnels.')).toBeInTheDocument()
    expect(['branch', 'lost'].map(stateIn)).toEqual(['', ''])
  })

  it('does not ask without an active peer', async () => {
    loadVpn(withPeers({ off: PEERS.off }))
    open()
    await screen.findByRole('link', { name: 'off' })
    expect(requests).toEqual([])
  })

  it('shows each active tunnel on the page of the peer', async () => {
    loadVpn(withPeers(PEERS))
    open('/branch')
    const panel = within(await screen.findByRole('region', { name: 'Live status' }))
    await panel.findByText('Down')
    expect(panel.getAllByRole('row').slice(1).map((row) => within(row).getAllByRole('cell').map((c) => c.textContent))).toEqual([
      ['1', 'Connected', '192.168.1.0/24 ↔ 10.0.1.0/24', '5m2s', '1K received, 3M sent'],
      ['2', 'Down', '192.168.2.0/24 ↔ 10.0.2.0/24', '', ''],
    ])
    expect(screen.getByText('Partly connected')).toBeInTheDocument()
  })

  it('has no live status on the page of a disabled peer', async () => {
    loadVpn(withPeers(PEERS))
    open('/off')
    await screen.findByRole('heading', { name: 'off' })
    expect(screen.queryByRole('region', { name: 'Live status' })).not.toBeInTheDocument()
  })
})

const connection = (mode?: string) => ({ authentication: mode ? { 'client-mode': mode } : {} })
const remoteAccess = (connections: unknown) => ({ ipsec: { 'remote-access': { connection: connections } } })
const pages: [string, ComponentType, unknown][] = [
  ['ipsec', IpsecRemoteAccessPage, remoteAccess({ staff: connection() })],
  ['openconnect', OpenconnectPage, { openconnect: { authentication: {} } }],
  ['l2tp', L2tpPage, { l2tp: { 'remote-access': { authentication: {} } } }],
  ['pptp', PptpPage, { pptp: { 'remote-access': { authentication: {} } } }],
  ['sstp', SstpPage, { sstp: { authentication: {} } }],
]
const users = async () => within(await screen.findByRole('region', { name: 'Connected users' }))

describe.each(pages)('connected users of %s', (kind, Page, config) => {
  it('are shown, and nothing about them is stored', async () => {
    loadVpn(config)
    renderWithProviders(<Page />)
    const panel = await users()
    await panel.findByText('alice')
    expect(panel.getAllByRole('cell').map((cell) => cell.textContent)).toEqual([
      'alice',
      '10.9.0.1',
      '192.0.2.61',
      '00:01:01',
      '227 B received, 55 B sent',
    ])
    expect(requests).toEqual([`/api/vpn/users/${kind}`])
    const stored = JSON.stringify([{ ...localStorage }, { ...sessionStorage }])
    expect(stored).not.toMatch(/alice|192\.0\.2\.61/)
  })

  it('are not asked for if the server is off', async () => {
    loadVpn({})
    renderWithProviders(<Page />)
    await screen.findAllByRole('button', { name: /^(Switch on|Add)/ })
    expect(screen.queryByRole('region', { name: 'Connected users' })).not.toBeInTheDocument()
    expect(requests).toEqual([])
  })
})

describe('connected users', () => {
  it('says when there are none, when the server is not running, and when it fails', async () => {
    loadVpn({ sstp: {} })
    answer('/api/vpn/users/sstp', { running: true, users: [] })
    renderWithProviders(<SstpPage />)
    const panel = await users()
    expect(await panel.findByText('No users are connected.')).toBeInTheDocument()

    const refresh = () => userEvent.click(panel.getByRole('button', { name: 'Refresh' }))
    answer('/api/vpn/users/sstp', { running: false, users: [] })
    await refresh()
    expect(await panel.findByText('VyOS says that the server is not running.')).toBeInTheDocument()
    answer('/api/vpn/users/sstp', { error: 'failed' }, 502)
    await refresh()
    expect(await panel.findByText('Failed to load the connected users.')).toBeInTheDocument()
    answer('/api/vpn/users/sstp', { error: 'not configured' }, 404)
    await refresh()
    expect(await panel.findByText('Not configured')).toBeInTheDocument()
  })

  it('says who is missing if clients sign in with only a certificate', async () => {
    const hint = /only a certificate \(x509\) are not listed/
    loadVpn(remoteAccess({ staff: connection(), machines: connection('x509') }))
    const { unmount } = renderWithProviders(<IpsecRemoteAccessPage />)
    expect(await screen.findByRole('button', { name: hint })).toBeInTheDocument()
    unmount()

    loadVpn(remoteAccess({ staff: connection('eap-tls'), machines: { ...connection('x509'), disable: {} } }))
    renderWithProviders(<IpsecRemoteAccessPage />)
    await (await users()).findByText('alice')
    await waitFor(() => expect(screen.queryByRole('button', { name: hint })).not.toBeInTheDocument())
  })
})
