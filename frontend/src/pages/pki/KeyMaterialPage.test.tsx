import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import KeyMaterialPage from './KeyMaterialPage'

const PKI = {
  'key-pair': { office: { public: { key: '••••••••' } } },
  dh: { dh2048: { parameters: 'MIIBdh' } },
  openvpn: { 'shared-secret': { start: { key: '••••••••' } } },
}

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const section = (name: string) => within(screen.getByRole('region', { name }))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: PKI })))
})

async function open(button: string) {
  renderWithProviders(<KeyMaterialPage />)
  await userEvent.click(await screen.findByRole('button', { name: button }))
}

describe('KeyMaterialPage', () => {
  it('lists key pairs and DH parameters', async () => {
    renderWithProviders(<KeyMaterialPage />)
    await screen.findByText('office')
    expect(section('Key pairs').getAllByRole('row')[1]).toHaveTextContent(/^officesetnone/)
    expect(section('Diffie-Hellman parameters').getByText('dh2048')).toBeInTheDocument()
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<KeyMaterialPage />)
    expect(await screen.findByText(/failed to load pki configuration/i)).toBeInTheDocument()
  })

  it('adds a key pair', async () => {
    await open('Add key pair')
    await waitFor(() => expect(field('Name')).toHaveFocus())
    await fill(field('Name'), 'branch')
    await fill(screen.getByLabelText('Public key'), '-----BEGIN PUBLIC KEY----- MIIB -----END PUBLIC KEY-----')
    await fill(screen.getByLabelText('Private key'), 'MIIE')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: ['pki', 'key-pair', 'branch', 'public', 'key'], value: 'MIIB' },
      { op: 'set', path: ['pki', 'key-pair', 'branch', 'private', 'key'], value: 'MIIE' },
    ])
  })

  it('adds and changes an OpenVPN key, without sending the masked one', async () => {
    const hex = '0123456789abcdef'.repeat(32)
    await open('Add OpenVPN key')
    await fill(field('Name'), 'office')
    await click('Queue changes')
    expect(screen.getByText('Paste the key.')).toBeInTheDocument()
    await fill(screen.getByLabelText(/^Key( \*)?$/), `-----BEGIN OpenVPN Static key V1-----${hex}-----END OpenVPN Static key V1-----`)
    await click('Queue changes')
    await click('Edit OpenVPN key start')
    expect(screen.getByLabelText(/^Key( \*)?$/)).toHaveValue('')
    await fill(field('Version'), '1')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: ['pki', 'openvpn', 'shared-secret', 'office', 'key'], value: hex },
      { op: 'set', path: ['pki', 'openvpn', 'shared-secret', 'start', 'version'], value: '1' },
    ])
  })

  it('changes a key pair', async () => {
    await open('Edit key pair office')
    expect(screen.getByLabelText('Public key')).toHaveAttribute('placeholder', 'Set, leave blank to keep')
    await fill(screen.getByLabelText('Private key'), 'MIIE')
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'set', path: ['pki', 'key-pair', 'office', 'private', 'key'], value: 'MIIE' }])
  })

  it('adds and changes DH parameters', async () => {
    await open('Add parameters')
    await fill(field('Name'), 'dh4096')
    await click('Queue changes')
    expect(field('Parameters')).toHaveAccessibleDescription('Paste the parameters.')
    await fill(field('Parameters'), 'MIICdh')
    await click('Queue changes')
    await click('Edit DH parameters dh2048')
    await fill(field('Parameters'), 'MIIBnew')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: ['pki', 'dh', 'dh4096', 'parameters'], value: 'MIICdh' },
      { op: 'set', path: ['pki', 'dh', 'dh2048', 'parameters'], value: 'MIIBnew' },
    ])
  })

  it('deletes both kinds', async () => {
    await open('Delete key pair office')
    await click('Delete DH parameters dh2048')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: ['pki', 'key-pair', 'office'] },
      { op: 'delete', path: ['pki', 'dh', 'dh2048'] },
    ])
  })
})
