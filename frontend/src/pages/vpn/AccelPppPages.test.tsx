import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { fill, renderWithProviders } from '../../test/testUtils'
import L2tpPage from './L2tpPage'
import PptpPage from './PptpPage'
import SstpPage from './SstpPage'
import {
  cells,
  check,
  choice,
  click,
  entry,
  field,
  loadVpn,
  openDrawer,
  queuedOps,
  queuedTexts,
  queueDrawer,
  resetQueue,
  storedQueue,
} from './vpnTestUtils'

const VPN = {
  l2tp: {
    'remote-access': {
      'outside-address': '192.0.2.1',
      'default-pool': 'clients',
      'client-ip-pool': {
        clients: { range: '10.0.0.10-10.0.0.99', 'next-pool': 'more' },
        more: { range: '10.1.0.0/24' },
      },
      'client-ipv6-pool': { six: { prefix: { '2001:db8::/48': {} } } },
      authentication: {
        'local-users': {
          username: {
            alice: { password: '••••', 'static-ip': '10.0.0.5' },
            bob: { password: '••••', disable: {}, 'static-ip': '*' },
          },
        },
        radius: { server: { '192.0.2.9': { key: '••••' } } },
      },
      'ipsec-settings': { authentication: { mode: 'pre-shared-secret', 'pre-shared-secret': '••••' } },
    },
  },
}
const l2tp = (...rest: string[]) => ['vpn', 'l2tp', 'remote-access', ...rest]
const user = (name: string, ...rest: string[]) => l2tp('authentication', 'local-users', 'username', name, ...rest)

beforeEach(() => {
  resetQueue()
  loadVpn(VPN)
})

describe('switching a server on', () => {
  it('asks for the first user, IPsec and addresses, and queues them together', async () => {
    loadVpn({})
    renderWithProviders(<L2tpPage />)
    await openDrawer('Switch on L2TP')
    // VyOS accepts that without a word.
    expect(screen.getByText(/ipsec is off, so l2tp runs without this protection/i)).toBeInTheDocument()
    await queueDrawer()
    for (const error of ['Enter a name.', 'Enter a password.', 'Enter the secret.', 'Enter at least one network or range.']) {
      expect(screen.getByText(error)).toBeInTheDocument()
    }
    await fill(field('First user'), 'alice')
    await fill(screen.getByLabelText(/^Password/), 'user-secret')
    await fill(screen.getByLabelText(/^Pre-shared secret/), 'ipsec-secret')
    await fill(field('Outside address'), '192.0.2.1')
    await fill(field('Gateway address'), '10.0.0.1')
    await userEvent.type(choice('Addresses for clients'), '10.0.0.10-10.0.0.99{Enter}')
    await queueDrawer()

    expect(queuedOps()).toEqual([
      { op: 'set', path: l2tp('gateway-address'), value: '10.0.0.1' },
      { op: 'set', path: l2tp('default-pool'), value: 'clients' },
      { op: 'set', path: l2tp('outside-address'), value: '192.0.2.1' },
      { op: 'set', path: l2tp('ipsec-settings', 'authentication', 'mode'), value: 'pre-shared-secret' },
      { op: 'set', path: l2tp('ipsec-settings', 'authentication', 'pre-shared-secret'), value: 'ipsec-secret' },
      { op: 'set', path: user('alice', 'password'), value: 'user-secret' },
      { op: 'set', path: l2tp('client-ip-pool', 'clients', 'range'), value: '10.0.0.10-10.0.0.99', additive: true },
    ])
    expect(new Set(queuedTexts())).toEqual(new Set(['L2TP']))
    expect(storedQueue()).not.toMatch(/user-secret|ipsec-secret/)
    expect(document.documentElement.innerHTML).not.toMatch(/user-secret|ipsec-secret/)
    // Everything else can follow before the commit.
    expect(cells('Users')).toEqual([['aliceNew', 'set', 'from the pool', '']])
    expect(choice('Default IPv4 pool')).toHaveValue('clients')
    expect(screen.queryByText(/vyos will reject/i)).not.toBeInTheDocument()
  })

  it('warns that nobody needs a password without authentication', async () => {
    loadVpn({})
    renderWithProviders(<PptpPage />)
    await openDrawer('Switch on PPTP')
    expect(screen.queryByLabelText(/^Pre-shared secret/)).not.toBeInTheDocument()
    await userEvent.selectOptions(choice('Method'), 'noauth')
    expect(screen.getByText(/everyone who reaches this router can connect/i)).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'First user' })).not.toBeInTheDocument()
  })

  it('needs certificates for SSTP, and no pool with RADIUS', async () => {
    loadVpn({})
    renderWithProviders(<SstpPage />)
    await openDrawer('Switch on SSTP')
    expect(screen.queryByRole('textbox', { name: 'Outside address' })).not.toBeInTheDocument()
    await userEvent.selectOptions(choice('Method'), 'radius')
    await fill(field('RADIUS server'), '192.0.2.9')
    await fill(screen.getByLabelText(/^Key/), 'radius-secret')
    await queueDrawer()
    expect(screen.getByText(/^Choose a certificate\./)).toBeInTheDocument()
    await userEvent.selectOptions(choice('Certificate'), 'router')
    await userEvent.selectOptions(choice('CA certificate'), 'root')
    await queueDrawer()
    expect(queuedOps()).toEqual([
      { op: 'set', path: ['vpn', 'sstp', 'authentication', 'mode'], value: 'radius' },
      { op: 'set', path: ['vpn', 'sstp', 'ssl', 'certificate'], value: 'router' },
      { op: 'set', path: ['vpn', 'sstp', 'ssl', 'ca-certificate'], value: 'root' },
      {
        op: 'set',
        path: ['vpn', 'sstp', 'authentication', 'radius', 'server', '192.0.2.9', 'key'],
        value: 'radius-secret',
      },
    ])
  })
})

describe('a server that is on', () => {
  it('shows users, pools and RADIUS servers', async () => {
    renderWithProviders(<L2tpPage />)
    await screen.findByText('alice')
    expect(cells('Users')).toEqual([
      ['alice', 'set', '10.0.0.5', ''],
      ['bobDisabled', 'set', 'from the pool', ''],
    ])
    expect(cells('IPv4 pools')).toEqual([
      ['clients', '10.0.0.10-10.0.0.99', 'more'],
      ['more', '10.1.0.0/24', ''],
    ])
    expect(cells('IPv6 pools')).toEqual([['six', '2001:db8::/48 (/64 each)', '']])
    expect(cells('RADIUS servers')).toEqual([['192.0.2.9', '1812', 'set']])
  })

  it('disables and enables a user with the option of the user', async () => {
    renderWithProviders(<L2tpPage />)
    // L2TP restarts for every change, so both ask first.
    for (const [action, name] of [['Disable', 'alice'], ['Enable', 'bob']]) {
      await userEvent.click(await screen.findByRole('button', { name: `${action} L2TP user ${name}` }))
      const dialog = screen.getByRole('dialog', { name: `${action} L2TP user ${name}?` })
      expect(dialog).toHaveTextContent('restarts L2TP and cuts off everyone who is connected')
      await userEvent.click(within(dialog).getByRole('button', { name: action }))
    }
    expect(queuedOps()).toEqual([
      { op: 'set', path: user('alice', 'disable') },
      { op: 'delete', path: user('bob', 'disable') },
    ])
  })

  it('edits a user without the password', async () => {
    renderWithProviders(<L2tpPage />)
    await openDrawer('Edit L2TP user bob')
    expect(field('User name')).toHaveAttribute('readonly')
    expect(field('Fixed address')).toHaveValue('')
    await check('Disabled')
    await fill(field('Upload (kbit/s)'), '1000')
    await queueDrawer()
    expect(screen.getByText('VyOS needs both limits or none.')).toBeInTheDocument()
    await fill(field('Download (kbit/s)'), '2000')
    await queueDrawer()
    expect(queuedOps()).toEqual([
      { op: 'delete', path: user('bob', 'disable') },
      { op: 'set', path: user('bob', 'rate-limit', 'upload'), value: '1000' },
      { op: 'set', path: user('bob', 'rate-limit', 'download'), value: '2000' },
    ])
  })

  it('edits pools, and names what uses one before it is deleted', async () => {
    renderWithProviders(<L2tpPage />)
    await openDrawer('Edit L2TP IPv6 pool six')
    await fill(entry('prefix 1').getByRole('textbox', { name: 'Length for each client' }), '56')
    await click('Add network')
    await queueDrawer()
    expect(screen.getByText('Enter a length.')).toBeInTheDocument()
    await click('Remove network 1')
    await queueDrawer()
    expect(queuedOps()).toEqual([
      { op: 'set', path: l2tp('client-ipv6-pool', 'six', 'prefix', '2001:db8::/48', 'mask'), value: '56' },
    ])
    const dialog = await openDrawer('Delete L2TP IPv4 pool more')
    expect(dialog.getByText(/pool clients continues with it\. vyos rejects/i)).toBeInTheDocument()
    await userEvent.click(dialog.getByRole('button', { name: 'Delete' }))
    expect(screen.getByText("Pool clients continues with more, which doesn't exist.")).toBeInTheDocument()
  })

  it('says what is missing when the last user is deleted', async () => {
    renderWithProviders(<L2tpPage />)
    await screen.findByText('alice')
    await click('Delete L2TP user alice')
    await click('Delete')
    expect(screen.queryByText(/vyos will reject/i)).not.toBeInTheDocument()
    await click('Delete L2TP user bob')
    await click('Delete')
    expect(screen.getByText('Add a user, or choose another authentication.')).toBeInTheDocument()
  })

  it('changes the settings with one button', async () => {
    renderWithProviders(<L2tpPage />)
    await screen.findByText('alice')
    await check('mschap-v2')
    await fill(field('New connections'), '1 per minute')
    expect(screen.getByText('Enter a rate like 1/min or 60/sec.')).toBeInTheDocument()
    await fill(field('New connections'), '1/min')
    await click('PPP and other options')
    await userEvent.selectOptions(choice('MPPE encryption'), 'require')
    await userEvent.selectOptions(choice('Protect with'), '')
    expect(screen.getByText(/without ipsec, others can read it/i)).toBeInTheDocument()
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: l2tp('authentication', 'protocols'), value: 'mschap-v2', additive: true },
      { op: 'set', path: l2tp('ppp-options', 'mppe'), value: 'require' },
      { op: 'set', path: l2tp('limits', 'connection-limit'), value: '1/min' },
      { op: 'delete', path: l2tp('ipsec-settings') },
    ])
  })

  it('protects L2TP with a certificate from PKI', async () => {
    renderWithProviders(<L2tpPage />)
    await screen.findByText('alice')
    await userEvent.selectOptions(choice('Protect with'), 'x509')
    await click('Queue changes')
    expect(screen.getByText(/^Choose a certificate\./)).toBeInTheDocument()
    expect(screen.getByText('Choose at least one CA.')).toBeInTheDocument()
    await userEvent.selectOptions(choice('Certificate'), 'router')
    await userEvent.type(choice('CA certificates'), 'root{Enter}')
    await fill(screen.getByLabelText('Passphrase of its key'), 'key-secret')
    await click('Queue changes')
    const authentication = l2tp('ipsec-settings', 'authentication')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...authentication, 'mode'], value: 'x509' },
      { op: 'delete', path: [...authentication, 'pre-shared-secret'] },
      { op: 'set', path: [...authentication, 'x509', 'certificate'], value: 'router' },
      { op: 'set', path: [...authentication, 'x509', 'passphrase'], value: 'key-secret' },
      { op: 'set', path: [...authentication, 'x509', 'ca-certificate'], value: 'root', additive: true },
    ])
    expect(storedQueue()).not.toContain('key-secret')
  })

  it('keeps the rare options of RADIUS and IPv6 in closed groups', async () => {
    renderWithProviders(<L2tpPage />)
    await screen.findByText('alice')
    expect(screen.queryByRole('textbox', { name: 'Tries' })).not.toBeInTheDocument()
    await click('RADIUS: changes during a session')
    await fill(field('Listen on address'), '192.0.2.1')
    expect(screen.getByText('Enter the key that the RADIUS server uses for it.')).toBeInTheDocument()
    await fill(screen.getByLabelText('Key for changes'), 'change-secret')
    await click('RADIUS: speed limits')
    await fill(field('Factor'), '0')
    expect(screen.getByText('Enter a number from 0.001 to 1000.')).toBeInTheDocument()
    await fill(field('Factor'), '0.5')
    await click('IPv6 interface IDs')
    await fill(choice('Of this router'), 'abcd:0:0:1')
    expect(screen.getByText('Enter random or four numbers like 0:0:0:1.')).toBeInTheDocument()
    await fill(choice('Of this router'), '0:0:0:1')
    await fill(screen.getByLabelText('Secret for calling-sid'), 'too short')
    expect(screen.getByText(/enter 16 to 128/i)).toBeInTheDocument()
    await fill(screen.getByLabelText('Secret for calling-sid'), 'long-enough-secret')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: l2tp('authentication', 'radius', 'rate-limit', 'multiplier'), value: '0.5' },
      { op: 'set', path: l2tp('authentication', 'radius', 'dynamic-author', 'server'), value: '192.0.2.1' },
      { op: 'set', path: l2tp('authentication', 'radius', 'dynamic-author', 'key'), value: 'change-secret' },
      { op: 'set', path: l2tp('ppp-options', 'ipv6-interface-id'), value: '0:0:0:1' },
      { op: 'set', path: l2tp('ppp-options', 'ipv6-peer-interface-id-secret'), value: 'long-enough-secret' },
    ])
    expect(storedQueue()).not.toMatch(/change-secret|long-enough-secret/)
  })

  it('says that a change disconnects everyone', async () => {
    renderWithProviders(<L2tpPage />)
    expect(await screen.findByText(/every change on this page restarts l2tp/i)).toBeInTheDocument()
  })

  it('removes the server only after it said what is cut', async () => {
    renderWithProviders(<L2tpPage />)
    const dialog = await openDrawer('Remove L2TP')
    expect(dialog.getByText(/all l2tp users are disconnected.*you lose access/i)).toBeInTheDocument()
    await userEvent.click(dialog.getByRole('button', { name: 'Remove' }))
    expect(queuedOps()).toEqual([{ op: 'delete', path: l2tp() }])
  })
})
