import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { queueChanges } from '../../store/pendingChanges'
import { fill, renderWithProviders } from '../../test/testUtils'
import IpsecCryptoPage from './IpsecCryptoPage'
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
  ipsec: {
    'ike-group': {
      IKE: { 'key-exchange': 'ikev2', proposal: { '10': { encryption: 'aes256', hash: 'sha256', 'dh-group': '14' } } },
      UNUSED: {},
    },
    'esp-group': { ESP: { proposal: { '1': {} } } },
    authentication: {
      psk: { branch: { id: ['192.0.2.1', '203.0.113.1'], secret: '••••' } },
      ppk: { quantum: { id: 'q1', secret: '••••' } },
    },
    'site-to-site': { peer: { branch: { 'ike-group': 'IKE', 'default-esp-group': 'ESP' } } },
  },
}
const path = (...rest: string[]) => ['vpn', 'ipsec', ...rest]

beforeEach(() => {
  resetQueue()
  loadVpn(VPN)
})

describe('IpsecCryptoPage', () => {
  it('shows all four lists, with defaults and users', async () => {
    renderWithProviders(<IpsecCryptoPage />)
    await screen.findByText('UNUSED')
    expect(cells('IKE groups')).toEqual([
      ['IKE', 'ikev2', '10: aes256 / sha256 / dh14', 'peer branch'],
      ['UNUSED', 'both', 'none', 'nothing'],
    ])
    expect(cells('ESP groups')).toEqual([['ESP', 'tunnel', '1: aes128 / sha1', 'peer branch']])
    expect(cells('Pre-shared keys')).toEqual([['branch', '192.0.2.1, 203.0.113.1', 'set']])
    expect(cells('Post-quantum keys')).toEqual([['quantum', 'q1', 'set']])
  })

  it('adds an IKE group with two proposals in one go', async () => {
    renderWithProviders(<IpsecCryptoPage />)
    await openDrawer('Add IKE group')
    await queueDrawer()
    expect(screen.getByText('Enter a name.')).toBeInTheDocument()
    await fill(field('Name'), 'NEW')
    await click('Add proposal')
    expect(entry('proposal 2').getByRole('textbox', { name: 'Number' })).toHaveValue('20')
    await userEvent.selectOptions(entry('proposal 2').getByRole('combobox', { name: 'Encryption' }), 'aes128')
    await check('Check whether the other side still answers')
    await queueDrawer()
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('ike-group', 'NEW', 'key-exchange'), value: 'ikev2' },
      { op: 'set', path: path('ike-group', 'NEW', 'dead-peer-detection') },
      { op: 'set', path: path('ike-group', 'NEW', 'proposal', '10', 'encryption'), value: 'aes256' },
      { op: 'set', path: path('ike-group', 'NEW', 'proposal', '10', 'hash'), value: 'sha256' },
      { op: 'set', path: path('ike-group', 'NEW', 'proposal', '10', 'dh-group'), value: '14' },
      { op: 'set', path: path('ike-group', 'NEW', 'proposal', '20', 'encryption'), value: 'aes128' },
      { op: 'set', path: path('ike-group', 'NEW', 'proposal', '20', 'hash'), value: 'sha256' },
      { op: 'set', path: path('ike-group', 'NEW', 'proposal', '20', 'dh-group'), value: '14' },
    ])
    expect(cells('IKE groups')[1][0]).toBe('NEWNew')
  })

  it('edits the proposals of an ESP group', async () => {
    renderWithProviders(<IpsecCryptoPage />)
    await openDrawer('Edit IPsec ESP group ESP')
    expect(entry('proposal 1').getByRole('textbox', { name: 'Number' })).toHaveAttribute('readonly')
    await userEvent.selectOptions(entry('proposal 1').getByRole('combobox', { name: 'Hash' }), 'sha512')
    await queueDrawer()
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('esp-group', 'ESP', 'proposal', '1', 'hash'), value: 'sha512' },
    ])
  })

  it('asks for a PRF where VyOS needs one', async () => {
    renderWithProviders(<IpsecCryptoPage />)
    await openDrawer('Edit IPsec IKE group IKE')
    await userEvent.selectOptions(choice('Hash'), 'sha256_96')
    expect(screen.getByText('Choose one: sha256_96 has none.')).toBeInTheDocument()
    await userEvent.selectOptions(choice('PRF'), 'prfsha256')
    expect(screen.queryByText('Choose one: sha256_96 has none.')).not.toBeInTheDocument()
  })

  it('names what still uses a group before it is deleted, and keeps saying so', async () => {
    renderWithProviders(<IpsecCryptoPage />)
    const dialog = await openDrawer('Delete IPsec IKE group IKE')
    expect(dialog.getByText(/still used by peer branch\. vyos rejects the commit/i)).toBeInTheDocument()
    await userEvent.click(dialog.getByRole('button', { name: 'Delete' }))
    expect(queuedOps()).toEqual([{ op: 'delete', path: path('ike-group', 'IKE') }])
    expect(cells('IKE groups')[0][0]).toBe('IKEStill in useTo be deleted')
  })

  it('counts queued users, and not those that will be deleted', async () => {
    queueChanges([{ op: 'delete', path: path('site-to-site', 'peer', 'branch') }], { kind: 'deleted', text: 'branch' })
    queueChanges([{ op: 'set', path: path('site-to-site', 'peer', 'new', 'ike-group'), value: 'UNUSED' }], {
      kind: 'new',
      text: 'new',
    })
    renderWithProviders(<IpsecCryptoPage />)
    await screen.findByText('UNUSED')
    expect(cells('IKE groups').map((row) => row[3])).toEqual(['nothing', 'peer new'])
    await click('Delete IPsec IKE group IKE')
    expect(queuedOps()).toContainEqual({ op: 'delete', path: path('ike-group', 'IKE') })
  })

  it('adds a pre-shared key without showing or storing it', async () => {
    renderWithProviders(<IpsecCryptoPage />)
    await openDrawer('Add pre-shared key')
    await fill(field('Name'), 'office')
    await queueDrawer()
    expect(screen.getByText('Enter at least one ID.')).toBeInTheDocument()
    expect(screen.getByText('Enter the key.')).toBeInTheDocument()
    await userEvent.type(choice('IDs'), '192.0.2.1,198.51.100.1{Enter}')
    await fill(screen.getByLabelText(/^Key/), 'super-secret')
    await queueDrawer()
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('authentication', 'psk', 'office', 'id'), value: '192.0.2.1', additive: true },
      { op: 'set', path: path('authentication', 'psk', 'office', 'id'), value: '198.51.100.1', additive: true },
      { op: 'set', path: path('authentication', 'psk', 'office', 'secret'), value: 'super-secret' },
    ])
    expect(cells('Pre-shared keys')[1]).toEqual(['officeNew', '192.0.2.1, 198.51.100.1', 'set'])
    expect(queuedTexts().join()).not.toContain('super-secret')
    expect(storedQueue()).not.toContain('super-secret')
    expect(document.documentElement.innerHTML).not.toContain('super-secret')
  })

  it('generates a pre-shared key and shows it once', async () => {
    userEvent.setup() // has a clipboard
    renderWithProviders(<IpsecCryptoPage />)
    await openDrawer('Add pre-shared key')
    await fill(field('Name'), 'office')
    await userEvent.type(choice('IDs'), '192.0.2.1{Enter}')
    await click('Generate Key')
    await click('Copy Key')
    const key = await navigator.clipboard.readText()
    // Like "generate psk random".
    expect(key).toMatch(/^[\da-f]{64}$/)
    expect(screen.getByRole('status')).toHaveTextContent(new RegExp(`shows it only now.*reveal it in the Config Tree.*${key}`))
    await queueDrawer()
    expect(queuedOps()[1]).toEqual({ op: 'set', path: path('authentication', 'psk', 'office', 'secret'), value: key })
    expect(storedQueue()).not.toContain(key)
    expect(document.documentElement.innerHTML).not.toContain(key)
  })

  it('doesn’t replace a pre-shared key without a second click, and hides it when it is changed', async () => {
    renderWithProviders(<IpsecCryptoPage />)
    await openDrawer('Edit IPsec pre-shared key branch')
    await click('Generate Key')
    expect(screen.getByLabelText(/^Key/)).toHaveValue('')
    await click('Replace Key')
    expect(screen.getByLabelText(/^Key/)).not.toHaveValue('')
    expect(screen.getByRole('status')).toBeInTheDocument()
    await fill(screen.getByLabelText(/^Key/), 'own')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('edits a pre-shared key and leaves its value alone', async () => {
    renderWithProviders(<IpsecCryptoPage />)
    await openDrawer('Edit IPsec pre-shared key branch')
    expect(screen.getByLabelText(/^Key/)).toHaveValue('')
    await click('Remove 203.0.113.1')
    await queueDrawer()
    expect(queuedOps()).toEqual([
      { op: 'delete', path: path('authentication', 'psk', 'branch', 'id'), value: '203.0.113.1' },
    ])
  })

  it('rejects an ID that another post-quantum key has', async () => {
    renderWithProviders(<IpsecCryptoPage />)
    await openDrawer('Add post-quantum key')
    await userEvent.type(choice('IDs'), 'q1{Enter}')
    await waitFor(() => expect(screen.getByText('q1: Already used by quantum.')).toBeInTheDocument())
  })
})
