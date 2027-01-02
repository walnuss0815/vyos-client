import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { fill, renderWithProviders } from '../../test/testUtils'
import { blankOpenconnectSettings, openconnectSettingsToOps } from '../../lib/vpnOpenconnectForm'
import OpenconnectPage from './OpenconnectPage'
import {
  cells,
  check,
  choice,
  click,
  field,
  loadVpn,
  openDrawer,
  queuedOps,
  queueDrawer,
  resetQueue,
  storedQueue,
} from './vpnTestUtils'

const VPN = {
  openconnect: {
    authentication: {
      mode: { local: 'password' },
      'local-users': { username: { alice: { password: '••••' }, bob: { password: '••••', disable: {} } } },
      radius: { server: { '192.0.2.9': { key: '••••' } } },
    },
    accounting: { radius: { server: { '192.0.2.10': { key: '••••', port: '1646' } } } },
    ssl: { certificate: 'router', passphrase: '••••' },
    'network-settings': { 'client-ip-settings': { subnet: '10.0.0.0/24' } },
  },
}
const path = (...rest: string[]) => ['vpn', 'openconnect', ...rest]
const user = (name: string, ...rest: string[]) => path('authentication', 'local-users', 'username', name, ...rest)
const OTP_KEY = '00112233445566778899'

beforeEach(() => {
  resetQueue()
  loadVpn(VPN)
})

describe('OpenconnectPage', () => {
  it('is switched on with a certificate and the first user', async () => {
    loadVpn({})
    renderWithProviders(<OpenconnectPage />)
    await openDrawer('Switch on OpenConnect')
    await userEvent.selectOptions(choice('Clients sign in with'), 'password-otp')
    await queueDrawer()
    for (const error of ['Enter a name.', 'Enter a password.', 'Enter a key.', /^Choose a certificate\./]) {
      expect(screen.getByText(error)).toBeInTheDocument()
    }
    await fill(field('First user'), 'alice')
    await fill(screen.getByLabelText(/^Password/), 'user-secret')
    await fill(screen.getByLabelText(/^Key for one-time codes/), OTP_KEY)
    await userEvent.selectOptions(choice('Certificate'), 'router')
    await fill(field('IPv4 network for clients'), '10.0.0.0/24')
    await queueDrawer()
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('authentication', 'mode', 'local'), value: 'password-otp' },
      { op: 'set', path: path('network-settings', 'client-ip-settings', 'subnet'), value: '10.0.0.0/24' },
      { op: 'set', path: path('ssl', 'certificate'), value: 'router' },
      { op: 'set', path: user('alice', 'password'), value: 'user-secret' },
      { op: 'set', path: user('alice', 'otp', 'key'), value: OTP_KEY },
    ])
    expect(storedQueue()).not.toMatch(/user-secret|00112233/)
    expect(document.documentElement.innerHTML).not.toMatch(/user-secret|00112233/)
  })

  it('shows users and both kinds of RADIUS servers', async () => {
    renderWithProviders(<OpenconnectPage />)
    await screen.findByText('alice')
    expect(cells('Users')).toEqual([
      ['alice', 'set', 'none'],
      ['bobDisabled', 'set', 'none'],
    ])
    expect(cells('RADIUS servers')).toEqual([['192.0.2.9', '1812', 'set']])
    expect(cells('Accounting servers')).toEqual([['192.0.2.10', '1646', 'set']])
  })

  it('changes the way to sign in, and says what is missing then', async () => {
    renderWithProviders(<OpenconnectPage />)
    await screen.findByText('alice')
    await userEvent.selectOptions(choice('Clients sign in with'), 'password-otp')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('authentication', 'mode', 'local'), value: 'password-otp' },
    ])
    expect(screen.getByText('Users without a one-time code key: alice, bob.')).toBeInTheDocument()

    await openDrawer('Edit OpenConnect user alice')
    await queueDrawer()
    expect(screen.getByText('Enter a key.')).toBeInTheDocument()
    await fill(screen.getByLabelText(/^Key/), 'abc')
    expect(screen.getByText(/at least 20 characters/i)).toBeInTheDocument()
    await fill(screen.getByLabelText(/^Key/), OTP_KEY)
    await queueDrawer()
    expect(queuedOps()[1]).toEqual({ op: 'set', path: user('alice', 'otp', 'key'), value: OTP_KEY })
    expect(screen.getByText('Users without a one-time code key: bob.')).toBeInTheDocument()
  })

  it('switches to RADIUS with accounting', async () => {
    renderWithProviders(<OpenconnectPage />)
    await screen.findByText('alice')
    await userEvent.selectOptions(choice('Clients sign in with'), 'radius')
    await check('Report sessions to the accounting servers')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: path('authentication', 'mode', 'local') },
      { op: 'set', path: path('authentication', 'mode', 'radius') },
      { op: 'set', path: path('accounting', 'mode', 'radius') },
    ])
    expect(screen.queryByText(/vyos will reject/i)).not.toBeInTheDocument()
  })

  it('needs all three settings for files, and removes them together', async () => {
    renderWithProviders(<OpenconnectPage />)
    await screen.findByText('alice')
    await click('Settings for single users or groups')
    expect(screen.getByText(/first create these files on the router/i)).toBeInTheDocument()
    await userEvent.selectOptions(choice('Files for'), 'group')
    expect(screen.getByText('Only possible if clients sign in with radius.')).toBeInTheDocument()
    await userEvent.selectOptions(choice('Files for'), 'user')
    await fill(field('Directory'), '/tmp/users')
    expect(screen.getByText('Has to be below /config/auth/.')).toBeInTheDocument()
    await fill(field('Directory'), '/config/auth/users')
    await click('Queue changes')
    expect(screen.getByText('Enter the file.')).toBeInTheDocument()
    await fill(field('File for everyone else'), '/config/auth/default.conf')
    await click('Queue changes')
    const files = path('authentication', 'identity-based-config')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...files, 'mode'], value: 'user' },
      { op: 'set', path: [...files, 'directory'], value: '/config/auth/users' },
      { op: 'set', path: [...files, 'default-config'], value: '/config/auth/default.conf' },
    ])
    const before = { ...blankOpenconnectSettings(), filesFor: 'user', filesDirectory: 'a', filesDefault: 'b' }
    expect(openconnectSettingsToOps(before, blankOpenconnectSettings())).toEqual([{ op: 'delete', path: files }])
  })

  it('adds an accounting server', async () => {
    renderWithProviders(<OpenconnectPage />)
    await openDrawer('Add accounting server')
    await fill(field('Address'), '192.0.2.11')
    await fill(screen.getByLabelText(/^Key/), 'radius-secret')
    await fill(field('Port'), '1813')
    await queueDrawer()
    const server = path('accounting', 'radius', 'server', '192.0.2.11')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...server, 'key'], value: 'radius-secret' },
      { op: 'set', path: [...server, 'port'], value: '1813' },
    ])
  })
})
