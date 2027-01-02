import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import DmvpnPage from './DmvpnPage'
import {
  cells,
  choice,
  click,
  entry,
  field,
  loadVpn,
  openDrawer,
  queuedOps,
  queueDrawer,
  resetQueue,
  storedQueue,
} from './vpnTestUtils'

const GRE = { encapsulation: 'gre', 'source-address': '192.0.2.1' }
const INTERFACES = {
  tunnel: {
    tun0: { ...GRE, address: '10.99.0.1/32' },
    tun1: { ...GRE, address: '10.98.0.2/32' },
    tun2: { ...GRE, address: '10.97.0.2/32' },
  },
}
const PROTOCOLS = {
  nhrp: {
    tunnel: {
      tun0: { 'network-id': '1', multicast: 'dynamic', redirect: {} },
      tun1: { 'network-id': '2', nhs: { 'tunnel-ip': { '10.98.0.1': { nbma: '198.51.100.1' } } } },
    },
  },
}
const VPN = {
  ipsec: {
    'ike-group': { IKE: { 'key-exchange': 'ikev2' } },
    'esp-group': { ESP: { mode: 'transport' } },
    profile: {
      offices: {
        'ike-group': 'IKE',
        'esp-group': 'ESP',
        authentication: { mode: 'pre-shared-secret', 'pre-shared-secret': '••••' },
        bind: { tunnel: 'tun0' },
      },
    },
  },
}
const tunnel = (name: string, ...rest: string[]) => ['protocols', 'nhrp', 'tunnel', name, ...rest]
const profile = (name: string, ...rest: string[]) => ['vpn', 'ipsec', 'profile', name, ...rest]

const answerPeers = (peers: unknown[]) =>
  server.use(http.get('/api/vpn/dmvpn/peers', () => HttpResponse.json({ peers })))

beforeEach(() => {
  resetQueue()
  loadVpn(VPN, { interfaces: INTERFACES, protocols: PROTOCOLS })
})

describe('DmvpnPage', () => {
  it('shows tunnels with their state, known routers and profiles', async () => {
    answerPeers([
      { interface: 'tun0', kind: 'dynamic', address: '10.99.0.2', publicAddress: '192.0.2.2' },
      { interface: 'tun1', kind: 'incomplete', address: '10.98.0.9' },
    ])
    renderWithProviders(<DmvpnPage />)
    await screen.findByText('Spoke, signed in')
    expect(cells('Tunnels')).toEqual([
      ['tun0', 'Hub', '1 spoke', '10.99.0.1/32', '', 'offices'],
      ['tun1Not encrypted', 'Spoke', 'Down', '10.98.0.2/32', '198.51.100.1', ''],
    ])
    expect(cells('IPsec profiles')).toEqual([['offices', 'tun0', 'IKE', 'ESP', 'set']])
    expect(screen.queryByText(/vyos will reject/i)).not.toBeInTheDocument()
  })

  it('says that the networks behind the other routers need routes', async () => {
    renderWithProviders(<DmvpnPage />)
    expect(
      await screen.findByRole('button', { name: /networks behind the other routers need routes or a routing protocol/ }),
    ).toBeInTheDocument()
  })

  it('shows a spoke as connected, and no state if it cannot be loaded', async () => {
    answerPeers([{ interface: 'tun1', kind: 'nhs', address: '10.98.0.1', publicAddress: '198.51.100.1' }])
    const { unmount } = renderWithProviders(<DmvpnPage />)
    expect(await screen.findByText('Connected')).toBeInTheDocument()
    expect(screen.getByText('No spokes')).toBeInTheDocument()
    unmount()
    server.use(http.get('/api/vpn/dmvpn/peers', () => HttpResponse.json({ error: 'x' }, { status: 502 })))
    renderWithProviders(<DmvpnPage />)
    expect(await screen.findByText(/failed to load the known routers/i)).toBeInTheDocument()
    expect(screen.queryByText('No spokes')).not.toBeInTheDocument()
  })

  it('adds a spoke, with a form that follows the role', async () => {
    renderWithProviders(<DmvpnPage />)
    await openDrawer('Add tunnel')
    expect(screen.getByText(/dmvpn needs a gre tunnel/i)).toBeInTheDocument()
    await fill(choice('Tunnel interface'), 'tun9')
    expect(screen.getByText(/it doesn't exist yet/i)).toBeInTheDocument()
    await fill(choice('Tunnel interface'), 'tun2')
    expect(screen.queryByText(/dmvpn needs a gre tunnel/i)).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('radio', { name: 'Hub' }))
    expect(screen.queryByRole('group', { name: 'Hubs' })).not.toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Show spokes the direct way to each other' })).toBeChecked()
    await userEvent.click(screen.getByRole('radio', { name: 'Spoke' }))
    expect(screen.queryByRole('checkbox', { name: 'Show spokes the direct way to each other' })).not.toBeInTheDocument()

    await queueDrawer()
    expect(screen.getByText('Enter the address of the hub in the tunnel.')).toBeInTheDocument()
    expect(screen.getByText('Enter the public address of the hub.')).toBeInTheDocument()
    await fill(entry('hub 1').getByRole('combobox', { name: 'Address in the tunnel' }), '10.97.0.1')
    await userEvent.type(entry('hub 1').getByRole('combobox', { name: 'Public address' }), '198.51.100.7{Enter}')
    await fill(screen.getByLabelText('Password'), 'much-too-long')
    expect(screen.getByText('At most 8 characters, without spaces.')).toBeInTheDocument()
    await fill(screen.getByLabelText('Password'), 'nhrp-pw')
    await queueDrawer()
    expect(queuedOps()).toEqual([
      { op: 'set', path: tunnel('tun2', 'network-id'), value: '1' },
      { op: 'set', path: tunnel('tun2', 'authentication'), value: 'nhrp-pw' },
      { op: 'set', path: tunnel('tun2', 'shortcut') },
      { op: 'set', path: tunnel('tun2', 'nhs', 'tunnel-ip', '10.97.0.1', 'nbma'), value: '198.51.100.7', additive: true },
    ])
    expect(storedQueue()).not.toContain('nhrp-pw')
    expect(document.documentElement.innerHTML).not.toContain('nhrp-pw')
  })

  it('removes DMVPN itself with the last tunnel, and can undo it', async () => {
    renderWithProviders(<DmvpnPage />)
    for (const name of ['tun0', 'tun1']) {
      const dialog = await openDrawer(`Delete DMVPN tunnel ${name}`)
      expect(dialog.getByText(/you lose access/i)).toBeInTheDocument()
      await userEvent.click(dialog.getByRole('button', { name: 'Delete' }))
    }
    expect(queuedOps()).toEqual([
      { op: 'delete', path: tunnel('tun0') },
      { op: 'delete', path: ['protocols', 'nhrp'] },
    ])
    await click('Restore DMVPN tunnel tun1')
    expect(queuedOps()).toEqual([{ op: 'delete', path: tunnel('tun0') }])
  })

  it('names the tunnels that VyOS does not accept anymore', async () => {
    const tunnels = { ...INTERFACES.tunnel, tun0: { ...GRE, address: '10.99.0.1/24' }, tun5: { ...GRE, address: '10.0.0.1/30' } }
    loadVpn(VPN, { interfaces: { tunnel: tunnels }, protocols: PROTOCOLS })
    renderWithProviders(<DmvpnPage />)
    expect(await screen.findByText(/vyos rejects every change to tun5 and can leave it out/i)).toBeInTheDocument()
    expect(screen.getByText('tun0: All its addresses have to end with /32, like 10.99.0.1/32.')).toBeInTheDocument()
  })

  it('asks before a profile is disabled that encrypts a tunnel', async () => {
    renderWithProviders(<DmvpnPage />)
    await openDrawer('Disable DMVPN IPsec profile offices')
    expect(screen.getByRole('dialog', { name: 'Disable DMVPN IPsec profile offices?' })).toHaveTextContent(/tun0/)
    expect(queuedOps()).toEqual([])
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Disable' }))
    expect(queuedOps()).toEqual([{ op: 'set', path: profile('offices', 'disable') }])
  })

  it('adds a profile for the tunnels without one, and warns before encryption ends', async () => {
    renderWithProviders(<DmvpnPage />)
    await openDrawer('Add IPsec profile')
    await queueDrawer()
    expect(screen.getByText('Enter the secret.')).toBeInTheDocument()
    await fill(field('Name'), 'others')
    await fill(screen.getByLabelText(/^Pre-shared secret/), 'profile-secret')
    await userEvent.selectOptions(choice('IKE group'), 'IKE')
    await userEvent.selectOptions(choice('ESP group'), 'ESP')
    await userEvent.type(choice('Tunnels'), 'tun0{Enter}')
    expect(screen.getByText('tun0: Already in profile offices.')).toBeInTheDocument()
    await click('Remove tun0')
    await queueDrawer()
    expect(queuedOps()).toEqual([
      { op: 'set', path: profile('others', 'authentication', 'mode'), value: 'pre-shared-secret' },
      { op: 'set', path: profile('others', 'ike-group'), value: 'IKE' },
      { op: 'set', path: profile('others', 'esp-group'), value: 'ESP' },
      { op: 'set', path: profile('others', 'authentication', 'pre-shared-secret'), value: 'profile-secret' },
      { op: 'set', path: profile('others', 'bind', 'tunnel'), value: 'tun1', additive: true },
    ])
    expect(storedQueue()).not.toContain('profile-secret')

    const dialog = await openDrawer('Delete DMVPN IPsec profile offices')
    expect(dialog.getByText(/everything through tun0 is then sent without encryption/i)).toBeInTheDocument()
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }))
    expect(queuedOps()).toHaveLength(6)
  })
})
