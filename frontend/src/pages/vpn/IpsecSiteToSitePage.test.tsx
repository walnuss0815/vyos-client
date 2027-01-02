import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { fill, renderWithProviders } from '../../test/testUtils'
import IpsecPeerPage from './IpsecPeerPage'
import IpsecSiteToSitePage from './IpsecSiteToSitePage'
import {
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
  ipsec: {
    'ike-group': { IKE: { 'key-exchange': 'ikev2' }, OLD: {} },
    'esp-group': { ESP: {}, TRANSPORT: { mode: 'transport' } },
    authentication: { ppk: { quantum: { id: 'q1', secret: '••••' } } },
    'site-to-site': {
      peer: {
        branch: {
          description: 'Branch office',
          'remote-address': ['203.0.113.1'],
          'local-address': '192.0.2.1',
          'ike-group': 'IKE',
          'default-esp-group': 'ESP',
          authentication: {
            mode: 'x509',
            x509: { certificate: 'router', passphrase: '••••', 'ca-certificate': 'root' },
          },
          tunnel: {
            '1': { local: { prefix: '192.168.1.0/24' }, remote: { prefix: '10.0.0.0/24', port: '443' } },
          },
        },
        routed: { disable: {}, 'dhcp-interface': 'eth0', authentication: { mode: 'rsa' }, vti: { bind: 'vti0' } },
      },
    },
  },
}
const path = (name: string, ...rest: string[]) => ['vpn', 'ipsec', 'site-to-site', 'peer', name, ...rest]
const optionsOf = (select: HTMLElement) =>
  within(select)
    .getAllByRole('option')
    .map((option) => option.textContent)

beforeEach(() => {
  resetQueue()
  loadVpn(VPN)
})

function open(route: string) {
  renderWithProviders(
    <Routes>
      <Route path="/vpn/ipsec-site-to-site" element={<IpsecSiteToSitePage />} />
      <Route path="/vpn/ipsec-site-to-site/:name" element={<IpsecPeerPage />} />
    </Routes>,
    { route: `/vpn/ipsec-site-to-site${route}` },
  )
}

describe('the list of peers', () => {
  it('shows tunnels and VTI interfaces', async () => {
    open('')
    await screen.findByText('Unknown')
    const rows = screen.getAllByRole('row').slice(1).map((row) => row.textContent)
    expect(rows).toEqual([
      'branchUnknown203.0.113.1192.0.2.1x509192.168.1.0/24 ↔ 10.0.0.0/24Branch office',
      'routedDisabledanyfrom DHCP on eth0rsavti0',
    ])
  })

  it('asks before a peer is disabled, and enables one at once', async () => {
    open('')
    await screen.findByText('Unknown')
    await click('Disable IPsec peer branch')
    expect(screen.getByRole('dialog', { name: 'Disable IPsec peer branch?' })).toHaveTextContent(/you lose access/)
    expect(queuedOps()).toEqual([])
    await click('Disable')
    expect(queuedOps()).toEqual([{ op: 'set', path: path('branch', 'disable') }])
    await click('Enable IPsec peer routed')
    expect(queuedOps()[1]).toEqual({ op: 'delete', path: path('routed', 'disable') })
  })

  it('warns in red when the checkbox disables a peer on its page, and not when it enables one', async () => {
    open('/branch')
    const disabled = async () => (await screen.findAllByRole('checkbox', { name: 'Disabled' }))[0]
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await userEvent.click(await disabled())
    const alert = screen.getByText(/The tunnels to this peer are cut/).closest('[role="alert"]')!
    expect(alert.getAttribute('style')).toContain('--mantine-color-red-')
  })

  it('does not warn on the page of a peer that is disabled already', async () => {
    open('/routed')
    const disabled = (await screen.findAllByRole('checkbox', { name: 'Disabled' }))[0]
    await userEvent.click(disabled)
    await userEvent.click(disabled)
    expect(screen.queryByText(/The tunnels to this peer are cut/)).not.toBeInTheDocument()
  })

  it('adds a peer with everything VyOS needs in one go', async () => {
    open('')
    await openDrawer('Add peer')
    await queueDrawer()
    for (const error of ['Enter a name.', 'Choose a method.', 'Add at least one tunnel or a VTI interface.']) {
      expect(screen.getByText(error)).toBeInTheDocument()
    }
    await fill(field('Name'), 'new')
    await userEvent.type(choice('Remote addresses'), '203.0.113.9{Enter}')
    await fill(choice('Local address'), '192.0.2.1')
    await userEvent.selectOptions(choice('IKE group'), 'IKE')
    await userEvent.selectOptions(choice('ESP group'), 'ESP')
    await userEvent.selectOptions(choice('Method'), 'pre-shared-secret')
    await click('Add tunnel')
    const tunnel = entry('tunnel 1')
    expect(tunnel.getByRole('textbox', { name: 'Number' })).toHaveValue('1')
    await userEvent.type(tunnel.getByRole('combobox', { name: 'Local networks' }), '192.168.1.0/24{Enter}')
    await userEvent.type(tunnel.getByRole('combobox', { name: 'Remote networks' }), '10.9.0.0/24{Enter}')
    await queueDrawer()

    expect(queuedOps()).toEqual([
      { op: 'set', path: path('new', 'remote-address'), value: '203.0.113.9', additive: true },
      { op: 'set', path: path('new', 'local-address'), value: '192.0.2.1' },
      { op: 'set', path: path('new', 'ike-group'), value: 'IKE' },
      { op: 'set', path: path('new', 'default-esp-group'), value: 'ESP' },
      { op: 'set', path: path('new', 'authentication', 'mode'), value: 'pre-shared-secret' },
      { op: 'set', path: path('new', 'tunnel', '1', 'local', 'prefix'), value: '192.168.1.0/24', additive: true },
      { op: 'set', path: path('new', 'tunnel', '1', 'remote', 'prefix'), value: '10.9.0.0/24', additive: true },
    ])
    expect(queuedTexts()[0]).toBe('IPsec peer new')
    // The page of the new peer is there before the commit.
    await userEvent.click(screen.getByRole('link', { name: 'new' }))
    expect(await screen.findByRole('heading', { name: 'new' })).toBeInTheDocument()
    expect(choice('Local address')).toHaveValue('192.0.2.1')
  })

  it('offers keys and certificates from PKI, only those that can be used', async () => {
    open('')
    await openDrawer('Add peer')
    await userEvent.selectOptions(choice('Method'), 'x509')
    expect(optionsOf(choice('Certificate'))).toEqual(['Choose a certificate', 'router'])
    await userEvent.selectOptions(choice('Method'), 'rsa')
    expect(optionsOf(choice('Local key'))).toEqual(['Choose a key pair', 'own'])
    expect(optionsOf(choice('Remote key'))).toEqual(['Choose a key pair', 'own', 'theirs'])
  })

  it('asks before it cuts the tunnels', async () => {
    open('')
    const dialog = await openDrawer('Delete IPsec peer branch')
    expect(dialog.getByText(/the tunnels to this peer are cut.*you lose access/i)).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
    await userEvent.click(dialog.getByRole('button', { name: 'Delete' }))
    expect(queuedOps()).toEqual([{ op: 'delete', path: path('branch') }])
  })
})

describe('the page of a peer', () => {
  it('shows what is set, and queues nothing without a change', async () => {
    open('/branch')
    await screen.findByRole('heading', { name: 'branch' })
    expect(field('Description')).toHaveValue('Branch office')
    expect(choice('Certificate')).toHaveValue('router')
    expect(screen.getByLabelText('Passphrase of its key')).toHaveValue('')
    expect(field('Remote port')).toHaveValue('443')
    expect(screen.getByRole('button', { name: 'Queue changes' })).toHaveAttribute('aria-disabled', 'true')
  })

  it('changes the method, tunnels, VTI and the post-quantum key together', async () => {
    open('/branch')
    await screen.findByRole('heading', { name: 'branch' })
    await userEvent.selectOptions(choice('Method'), 'rsa')
    await userEvent.selectOptions(choice('Local key'), 'own')
    await userEvent.selectOptions(choice('Remote key'), 'theirs')
    await fill(screen.getByLabelText('Passphrase of the local key'), 'super-secret')
    await fill(field('Local port'), '8443')
    await click('Post-quantum key')
    await fill(choice('Key ID'), 'q1')
    await click('VTI interface')
    await fill(choice('Interface'), 'vti1')
    await check('Always use UDP')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('branch', 'authentication', 'mode'), value: 'rsa' },
      { op: 'set', path: path('branch', 'authentication', 'ppk', 'id'), value: 'q1' },
      { op: 'set', path: path('branch', 'vti', 'bind'), value: 'vti1' },
      { op: 'set', path: path('branch', 'force-udp-encapsulation') },
      { op: 'delete', path: path('branch', 'authentication', 'x509') },
      { op: 'set', path: path('branch', 'authentication', 'rsa', 'local-key'), value: 'own' },
      { op: 'set', path: path('branch', 'authentication', 'rsa', 'remote-key'), value: 'theirs' },
      { op: 'set', path: path('branch', 'authentication', 'rsa', 'passphrase'), value: 'super-secret' },
      { op: 'set', path: path('branch', 'tunnel', '1', 'local', 'port'), value: '8443' },
    ])
    expect(document.documentElement.innerHTML).not.toContain('super-secret')
    expect(storedQueue()).not.toContain('super-secret')
    expect(screen.getByText('Changes queued')).toBeInTheDocument()
  })

  it('says what VyOS would reject', async () => {
    open('/branch')
    await screen.findByRole('heading', { name: 'branch' })
    await userEvent.selectOptions(choice('IKE group'), 'OLD')
    await userEvent.selectOptions(choice('Childless IKE'), 'allow')
    expect(screen.getByText('Needs ikev2 as the IKE version of group OLD.')).toBeInTheDocument()
    await userEvent.selectOptions(choice('ESP group'), 'TRANSPORT')
    expect(screen.getAllByText(/not possible with esp group TRANSPORT/i)).toHaveLength(2)
    await click('Remove tunnel 1')
    await click('Queue changes')
    expect(screen.getByText('Add at least one tunnel or a VTI interface.')).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
  })

  it('accepts a DHCP interface instead of a local address', async () => {
    open('/routed')
    await screen.findByRole('heading', { name: 'routed' })
    await userEvent.selectOptions(choice('IKE group'), 'IKE')
    await userEvent.selectOptions(choice('ESP group'), 'ESP')
    await userEvent.selectOptions(choice('Local key'), 'own')
    await userEvent.selectOptions(choice('Remote key'), 'theirs')
    await fill(choice('Or the address from DHCP on'), 'eth1')
    expect(screen.getByText("eth1 doesn't get its address with DHCP.")).toBeInTheDocument()
    await fill(choice('Or the address from DHCP on'), 'eth0')
    await fill(choice('Local address'), '192.0.2.1')
    expect(screen.getByText(/with a vti interface, enter an address or an interface/i)).toBeInTheDocument()
    await userEvent.clear(choice('Local address'))
    await userEvent.selectOptions(choice('Second session'), 'replace')
    await click('Queue changes')
    expect(queuedOps()).toHaveLength(5)
    expect(queuedOps()).toContainEqual({ op: 'set', path: path('routed', 'unique'), value: 'replace' })
  })

  it('says when there is no such peer', async () => {
    open('/gone')
    expect(await screen.findByText('There is no IPsec peer gone.')).toBeInTheDocument()
  })
})
