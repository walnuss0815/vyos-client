import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, expect, it } from 'vitest'
import { expectFields, olderRouter, openGroups } from '../../test/olderRouter'
import { renderWithProviders } from '../../test/testUtils'
import IpsecCryptoPage from './IpsecCryptoPage'
import IpsecPeerPage from './IpsecPeerPage'
import IpsecRemoteAccessPage from './IpsecRemoteAccessPage'
import IpsecSettingsPage from './IpsecSettingsPage'
import L2tpPage from './L2tpPage'
import OpenconnectPage from './OpenconnectPage'
import PptpPage from './PptpPage'
import SstpPage from './SstpPage'
import { choice, click, loadVpn, openDrawer, queuedOps, resetQueue } from './vpnTestUtils'

const VPN = {
  l2tp: { 'remote-access': { 'gateway-address': '10.0.0.1' } },
  pptp: { 'remote-access': { 'gateway-address': '10.0.0.1' } },
  sstp: { 'gateway-address': '10.0.0.1' },
  openconnect: { authentication: { mode: { local: 'password' } } },
  ipsec: {
    'ike-group': { IKE: { proposal: { '10': { encryption: 'aes256' } } } },
    'esp-group': { ESP: { proposal: { '10': { encryption: 'aes256' } } } },
    'remote-access': { connection: { staff: { 'ike-group': 'IKE' } } },
    'site-to-site': { peer: { branch: { 'ike-group': 'IKE', authentication: { mode: 'rsa' } } } },
  },
}

beforeEach(() => {
  resetQueue()
  loadVpn(VPN)
})

const PEER = (
  <Routes>
    <Route path="/peer/:name" element={<IpsecPeerPage />} />
  </Routes>
)
const ACCEL = {
  options: ['authentication mode', 'authentication radius max-try', 'ppp-options ipv6-interface-id'],
  present: ['Method', 'Tries', 'Of this router'],
  absent: ['Sign the requests', 'Only accept signed answers', 'Secret for calling-sid'],
}

interface Case {
  name: string
  ui: ReactElement
  route?: string
  form: RegExp
  base: string
  options: string[]
  present: string[]
  absent: string[]
}

const CASES: Case[] = [
  { name: 'L2TP', ui: <L2tpPage />, form: /^L2TP/, base: 'vpn l2tp remote-access', ...ACCEL },
  { name: 'PPTP', ui: <PptpPage />, form: /^PPTP/, base: 'vpn pptp remote-access', ...ACCEL },
  { name: 'SSTP', ui: <SstpPage />, form: /^SSTP/, base: 'vpn sstp', ...ACCEL },
  {
    name: 'OpenConnect',
    ui: <OpenconnectPage />,
    form: /^OpenConnect/,
    base: 'vpn openconnect',
    options: ['listen-address', 'authentication group'],
    present: ['Listen address', 'Clients sign in with', 'Groups to choose from'],
    absent: ['Scripts', 'After a client connected', 'After a client disconnected'],
  },
  {
    name: 'IPsec',
    ui: <IpsecSettingsPage />,
    form: /^IPsec/,
    base: 'vpn ipsec',
    options: ['options interface', 'log level'],
    present: ['Interface for virtual addresses', 'Level'],
    absent: ['Protection against floods', 'Threads', 'Block one address from'],
  },
  {
    name: 'a peer',
    ui: PEER,
    route: '/peer/branch',
    form: /^IPsec peer/,
    base: 'vpn ipsec site-to-site peer *',
    options: ['replay-window', 'connection-type'],
    present: ['Who connects', 'Replay window (packets)'],
    absent: ['Post-quantum key', 'Key ID', 'Childless IKE', 'Second session'],
  },
]

it.each(CASES)('has only the fields of $name that the router knows', async ({ ui, route, form, base, options, ...labels }) => {
  olderRouter('2025.11', base, options)
  renderWithProviders(ui, { route })
  const area = await screen.findByRole('form', { name: form })
  await openGroups()
  expectFields(labels, area)
  expect(area).not.toHaveTextContent(/older versions/i)
  expect(queuedOps()).toEqual([])
})

const optionsOf = (select: HTMLElement) =>
  within(select)
    .getAllByRole<HTMLOptionElement>('option')
    .map(({ value }) => value)

it('has only the fields of a connection that the router knows', async () => {
  olderRouter('2025.11', 'vpn ipsec remote-access connection *', ['replay-window', 'unique', 'local port'])
  renderWithProviders(<IpsecRemoteAccessPage />)
  await openDrawer('Edit IPsec connection staff')
  await openGroups()
  const present = ['Replay window (packets)', 'Second session', 'Only to port']
  const absent = ['Always send the certificate', 'Post-quantum key', 'Key ID', 'Childless IKE']
  expectFields({ present, absent }, screen.getByRole('dialog'))
})

it('has no post-quantum keys, and no DH groups that the router rejects', async () => {
  olderRouter('2025.11', 'vpn ipsec', ['authentication psk * secret-type', 'ike-group * proposal * dh-group'])
  renderWithProviders(<IpsecCryptoPage />)
  await openDrawer('Edit IPsec IKE group IKE')
  expectFields({ present: ['DH group'], absent: ['Long packet counter'] }, screen.getByRole('dialog'))
  expect(optionsOf(choice('DH group')).at(-1)).toBe('32')
  await click('Cancel')
  expect(screen.getByRole('region', { name: 'Pre-shared keys' })).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Post-quantum keys' })).not.toBeInTheDocument()
  await openDrawer('Add pre-shared key')
  expect(optionsOf(choice('Format of the key'))).toEqual(['', 'plaintext', 'base64'])
})

it('offers only the ways to sign in and to connect that the router has', async () => {
  olderRouter('2025.11', 'vpn openconnect', ['authentication mode local'])
  const { unmount } = renderWithProviders(<OpenconnectPage />)
  await screen.findByRole('form', { name: /^OpenConnect/ })
  expect(optionsOf(choice('Clients sign in with'))).toEqual(['', 'password', 'otp', 'password-otp', 'radius'])
  unmount()

  olderRouter('2025.11', 'vpn ipsec site-to-site peer *', ['connection-type'])
  renderWithProviders(PEER, { route: '/peer/branch' })
  await screen.findByRole('form', { name: /^IPsec peer/ })
  await userEvent.selectOptions(choice('Who connects'), 'respond')
  expect(optionsOf(choice('Who connects'))).toEqual(['', 'initiate', 'respond', 'none'])
})
