import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { fill, renderWithProviders } from '../../test/testUtils'
import IpsecRemoteAccessPage from './IpsecRemoteAccessPage'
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

const VPN = {
  ipsec: {
    'ike-group': { IKE: { 'key-exchange': 'ikev2' }, OLD: { 'key-exchange': 'ikev1' } },
    'esp-group': { ESP: {} },
    'remote-access': {
      connection: {
        staff: {
          'local-address': '192.0.2.1',
          'ike-group': 'IKE',
          'esp-group': 'ESP',
          pool: 'staff',
          authentication: {
            x509: { certificate: 'router', 'ca-certificate': 'root' },
            'local-users': { username: { alice: { password: '••••' } } },
          },
        },
      },
      pool: { staff: { prefix: '10.0.0.0/24', 'name-server': '192.0.2.53' } },
      radius: { timeout: '5', server: { '192.0.2.9': { key: '••••', 'disable-accounting': {} } } },
    },
  },
}
const path = (...rest: string[]) => ['vpn', 'ipsec', 'remote-access', ...rest]
const connection = (...rest: string[]) => path('connection', ...rest)

const queueSettings = (target: string) =>
  userEvent.click(within(screen.getByRole('form', { name: `${target} settings` })).getByRole('button', { name: 'Queue changes' }))

beforeEach(() => {
  resetQueue()
  loadVpn(VPN)
})

describe('IpsecRemoteAccessPage', () => {
  it('shows connections with their pools, pools, servers and settings', async () => {
    renderWithProviders(<IpsecRemoteAccessPage />)
    await screen.findByText('10.0.0.0/24')
    expect(cells('Connections')).toEqual([['staff', '192.0.2.1', 'eap-mschapv2', 'alice', 'staff', '']])
    expect(cells('Address pools')).toEqual([['staff', '10.0.0.0/24', '192.0.2.53']])
    expect(cells('RADIUS servers')).toEqual([['192.0.2.9No accounting', '1812', 'set']])
    expect(field('Timeout (seconds)')).toHaveValue('5')
  })

  it('asks before a connection is disabled', async () => {
    renderWithProviders(<IpsecRemoteAccessPage />)
    await screen.findByText('10.0.0.0/24')
    await click('Disable IPsec connection staff')
    expect(screen.getByRole('dialog', { name: 'Disable IPsec connection staff?' })).toHaveTextContent(/you lose access/)
    expect(queuedOps()).toEqual([])
    await click('Disable')
    expect(queuedOps()).toEqual([{ op: 'set', path: connection('staff', 'disable') }])
  })

  it('warns in red when the checkbox disables a connection', async () => {
    renderWithProviders(<IpsecRemoteAccessPage />)
    await openDrawer('Edit IPsec connection staff')
    await userEvent.click(screen.getAllByRole('checkbox', { name: 'Disabled' })[0])
    const alert = screen.getByText(/Its users are disconnected/).closest('[role="alert"]')!
    expect(alert.getAttribute('style')).toContain('--mantine-color-red-')
  })

  it('adds a connection with a certificate, a user and a pool in one go', async () => {
    renderWithProviders(<IpsecRemoteAccessPage />)
    await openDrawer('Add connection')
    await queueDrawer()
    for (const error of ['Enter a name.', /^Choose a certificate\./, 'Choose at least one CA.']) {
      expect(screen.getByText(error)).toBeInTheDocument()
    }
    await fill(field('Name'), 'guests')
    await fill(choice('Local address'), 'any')
    await userEvent.selectOptions(choice('IKE group'), 'OLD')
    expect(screen.getByText('Clients need ikev2 as the IKE version of OLD.')).toBeInTheDocument()
    await userEvent.selectOptions(choice('IKE group'), 'IKE')
    await userEvent.selectOptions(choice('ESP group'), 'ESP')
    await userEvent.selectOptions(choice('Certificate'), 'router')
    await userEvent.type(choice('CA certificates'), 'root{Enter}')
    await click('Add user')
    await fill(entry('user 1').getByRole('textbox', { name: 'User name' }), 'bob')
    await fill(entry('user 1').getByLabelText(/^Password/), 'super-secret')
    await userEvent.type(choice('Address pools'), 'staff{Enter}')
    await queueDrawer()

    const auth = connection('guests', 'authentication')
    expect(queuedOps()).toEqual([
      { op: 'set', path: connection('guests', 'local-address'), value: 'any' },
      { op: 'set', path: connection('guests', 'ike-group'), value: 'IKE' },
      { op: 'set', path: connection('guests', 'esp-group'), value: 'ESP' },
      { op: 'set', path: connection('guests', 'pool'), value: 'staff', additive: true },
      { op: 'set', path: [...auth, 'x509', 'certificate'], value: 'router' },
      { op: 'set', path: [...auth, 'x509', 'ca-certificate'], value: 'root', additive: true },
      { op: 'set', path: [...auth, 'local-users', 'username', 'bob', 'password'], value: 'super-secret' },
    ])
    expect(storedQueue()).not.toContain('super-secret')
    expect(document.documentElement.innerHTML).not.toContain('super-secret')
  })

  it('generates a pre-shared secret and shows it once', async () => {
    renderWithProviders(<IpsecRemoteAccessPage />)
    await openDrawer('Edit IPsec connection staff')
    await userEvent.selectOptions(choice('Proves who it is with'), 'pre-shared-secret')
    await click('Generate Pre-shared secret')
    const secret = screen.getByLabelText<HTMLInputElement>(/^Pre-shared secret/).value
    expect(secret).toMatch(/^[\da-f]{64}$/)
    expect(screen.getByRole('status')).toHaveTextContent(secret)
    await queueDrawer()
    expect(queuedOps()).toContainEqual({
      op: 'set',
      path: connection('staff', 'authentication', 'pre-shared-secret'),
      value: secret,
    })
    expect(storedQueue()).not.toContain(secret)
    expect(document.documentElement.innerHTML).not.toContain(secret)
  })

  it('still shows the generated secret after another choice and back', async () => {
    renderWithProviders(<IpsecRemoteAccessPage />)
    await openDrawer('Edit IPsec connection staff')
    await userEvent.selectOptions(choice('Proves who it is with'), 'pre-shared-secret')
    await click('Generate Pre-shared secret')
    const secret = screen.getByLabelText<HTMLInputElement>(/^Pre-shared secret/).value
    await userEvent.selectOptions(choice('Proves who it is with'), 'x509')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    await userEvent.selectOptions(choice('Proves who it is with'), 'pre-shared-secret')
    expect(screen.getByLabelText(/^Pre-shared secret/)).toHaveValue(secret)
    expect(screen.getByRole('status')).toHaveTextContent(secret)
    expect(screen.getByRole('button', { name: 'Copy Pre-shared secret' })).toBeInTheDocument()
  })

  it('checks pools against what the connection can use', async () => {
    renderWithProviders(<IpsecRemoteAccessPage />)
    await openDrawer('Edit IPsec connection staff')
    await userEvent.type(choice('Address pools'), 'gone{Enter}')
    expect(screen.getByText('gone: There is no such pool.')).toBeInTheDocument()
    await click('Remove gone')
    await userEvent.type(choice('Address pools'), 'radius{Enter}')
    expect(screen.getByText("radius: Can't be combined with others.")).toBeInTheDocument()
    await click('Remove staff')
    expect(screen.getByText('radius: Only possible if clients sign in with eap-radius.')).toBeInTheDocument()
    await userEvent.selectOptions(choice('Sign in with'), 'eap-radius')
    expect(screen.queryByText(/^radius: /)).not.toBeInTheDocument()
  })

  it('warns before it deletes a connection, or a pool that is in use', async () => {
    renderWithProviders(<IpsecRemoteAccessPage />)
    let dialog = await openDrawer('Delete IPsec connection staff')
    expect(dialog.getByText(/users are disconnected.*you lose access/i)).toBeInTheDocument()
    await userEvent.click(dialog.getByRole('button', { name: 'Cancel' }))
    dialog = await openDrawer('Delete IPsec address pool staff')
    expect(dialog.getByText(/still used by connection staff/i)).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
  })

  it('takes a network or a range for a pool, not both', async () => {
    renderWithProviders(<IpsecRemoteAccessPage />)
    await openDrawer('Edit IPsec address pool staff')
    await fill(field('Or from'), '10.0.0.10')
    expect(screen.getByText('Enter a network or a range, not both.')).toBeInTheDocument()
    await userEvent.clear(field('Network'))
    await fill(field('To'), '10.0.0.5')
    expect(screen.getByText('Has to come after the first address.')).toBeInTheDocument()
    await fill(field('To'), '10.0.0.20')
    await queueDrawer()
    expect(queuedOps()).toEqual([
      { op: 'delete', path: path('pool', 'staff', 'prefix') },
      { op: 'set', path: path('pool', 'staff', 'range', 'start'), value: '10.0.0.10' },
      { op: 'set', path: path('pool', 'staff', 'range', 'stop'), value: '10.0.0.20' },
    ])
  })

  it('sets a DHCP server, and offers it as the source of addresses', async () => {
    renderWithProviders(<IpsecRemoteAccessPage />)
    await screen.findByText('10.0.0.0/24')
    await fill(field('DHCP server'), '192.168.1.255')
    await queueSettings('IPsec DHCP')
    await openDrawer('Edit IPsec connection staff')
    await click('Remove staff')
    await userEvent.type(choice('Address pools'), 'dhcp{Enter}')
    await queueDrawer()
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('dhcp', 'server'), value: '192.168.1.255' },
      { op: 'set', path: connection('staff', 'pool'), value: 'dhcp', additive: true },
      { op: 'delete', path: connection('staff', 'pool'), value: 'staff' },
    ])
    await userEvent.clear(field('DHCP server'))
    expect(screen.getByText('A connection uses it.')).toBeInTheDocument()
  })

  it('sets the rare options of a connection', async () => {
    renderWithProviders(<IpsecRemoteAccessPage />)
    await openDrawer('Edit IPsec connection staff')
    await fill(field('Name of this router'), 'vpn.example.com')
    await userEvent.type(choice('Networks for the clients'), '192.168.1.0/24{Enter}')
    await click('Other options')
    await fill(choice('VTI interface'), 'vti9')
    expect(screen.getByText('There is no VTI interface vti9.')).toBeInTheDocument()
    await fill(choice('VTI interface'), 'vti1')
    await click('Post-quantum key')
    await fill(choice('Key ID'), 'q1')
    await queueDrawer()
    expect(queuedOps()).toEqual([
      { op: 'set', path: connection('staff', 'authentication', 'local-id'), value: 'vpn.example.com' },
      { op: 'set', path: connection('staff', 'local', 'prefix'), value: '192.168.1.0/24', additive: true },
      { op: 'set', path: connection('staff', 'bind'), value: 'vti1' },
      { op: 'set', path: connection('staff', 'authentication', 'ppk', 'id'), value: 'q1' },
    ])
  })

  it('edits a RADIUS server without its key', async () => {
    renderWithProviders(<IpsecRemoteAccessPage />)
    await openDrawer('Edit IPsec RADIUS server 192.0.2.9')
    await fill(field('Port'), '1645')
    await queueDrawer()
    expect(queuedOps()).toEqual([{ op: 'set', path: path('radius', 'server', '192.0.2.9', 'port'), value: '1645' }])
  })

  // The old form kept its values after a commit or a discarded change.
  it('follows the queue in the settings form', async () => {
    renderWithProviders(<IpsecRemoteAccessPage />)
    await screen.findByText('10.0.0.0/24')
    await fill(field('NAS identifier'), 'router')
    await queueSettings('IPsec RADIUS')
    expect(queuedOps()).toEqual([{ op: 'set', path: path('radius', 'nas-identifier'), value: 'router' }])
    usePendingChangesStore.getState().clear()
    expect(await screen.findByRole('textbox', { name: 'NAS identifier' })).toHaveValue('')
  })
})
