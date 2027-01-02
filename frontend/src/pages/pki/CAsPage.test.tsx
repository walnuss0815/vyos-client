import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { downloadTextFile } from '../../lib/downloadFile'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import CAsPage from './CAsPage'

vi.mock('../../lib/downloadFile')

const PKI = {
  ca: {
    root: {
      description: 'Root CA',
      certificate: 'MIIBroot',
      private: { key: '••••••••' },
      crl: ['MIICone', 'MIICtwo'],
    },
    old: { certificate: 'MIIBold', revoke: {} },
  },
}
const caPath = (name: string, ...rest: string[]) => ['pki', 'ca', name, ...rest]

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const privateKey = () => screen.getByLabelText('Private key')
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const cells = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        .slice(0, -1)
        .map((cell) => cell.textContent),
    )

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: PKI })))
})

async function openForm(button: string, focus: string) {
  renderWithProviders(<CAsPage />)
  await userEvent.click(await screen.findByRole('button', { name: button }))
  await waitFor(() => expect(field(focus)).toHaveFocus())
}

describe('CAsPage', () => {
  it('lists the CAs with their expiry', async () => {
    server.use(
      http.get('/api/pki/expiry', () =>
        HttpResponse.json({ certificates: [], cas: [{ name: 'old', notAfter: '2000-01-01T12:00:00Z' }] }),
      ),
    )
    renderWithProviders(<CAsPage />)
    await screen.findByText(/^Expired /)
    expect(cells()).toEqual([
      ['oldRevoked', '', 'none', expect.stringMatching(/^Expired .*2000/)],
      ['rootPrivate key', 'Root CA', '2', ''],
    ])
  })

  it('downloads the certificate of a CA, without its key and a password', async () => {
    const body = 'MIIB'.repeat(20)
    server.use(
      http.get('/api/config/tree', () =>
        HttpResponse.json({ data: { ca: { root: { ...PKI.ca.root, certificate: body }, empty: { description: 'x' } } } }),
      ),
    )
    renderWithProviders(<CAsPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Download certificate of CA root' }))
    expect(downloadTextFile).toHaveBeenCalledExactlyOnceWith(
      'root.crt',
      `-----BEGIN CERTIFICATE-----\n${body.slice(0, 64)}\n${body.slice(64)}\n-----END CERTIFICATE-----\n`,
      'application/x-x509-ca-cert',
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Download certificate of CA empty' })).not.toBeInTheDocument()
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<CAsPage />)
    expect(await screen.findByText(/failed to load pki configuration/i)).toBeInTheDocument()
  })

  it('adds a CA with its key and a revocation list, and never shows the key again', async () => {
    await openForm('Add CA', 'Name')
    await fill(field('Name'), 'branch')
    await fill(field('Certificate'), '-----BEGIN CERTIFICATE-----\nMIIB\nnew=\n-----END CERTIFICATE-----')
    await fill(privateKey(), '-----BEGIN PRIVATE KEY-----\nMIIE\nsecret=\n-----END PRIVATE KEY-----')
    await click('Add revocation list')
    await fill(field('Revocation list'), 'MIICnew=')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: caPath('branch', 'certificate'), value: 'MIIBnew=' },
      { op: 'set', path: caPath('branch', 'private', 'key'), value: 'MIIEsecret=' },
      { op: 'set', path: caPath('branch', 'crl'), value: 'MIICnew=', additive: true },
    ])

    expect(cells()[0]).toEqual(['branchPrivate keyNew', '', '1', ''])
    await click('Edit CA branch')
    expect(privateKey()).toHaveValue('')
    expect(document.body.innerHTML).not.toContain('MIIEsecret')
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('MIIEsecret')
    expect(usePendingChangesStore.getState().changes.map((c) => c.summary?.text + c.label).join()).not.toContain('secret=')
  })

  it('rejects what VyOS rejects', async () => {
    await openForm('Add CA', 'Name')
    await fill(field('Name'), 'a b')
    expect(field('Name')).toHaveAccessibleDescription(/^Use only letters/)
    await fill(field('Name'), 'root')
    expect(field('Name')).toHaveAccessibleDescription('root already exists. Enter another one.')
    await fill(privateKey(), '-----BEGIN CERTIFICATE-----MIIB-----END CERTIFICATE-----')
    expect(privateKey()).toHaveAccessibleDescription(/^This is not a private key/)
    await fill(privateKey(), '-----BEGIN ENCRYPTED PRIVATE KEY-----MIIB-----END ENCRYPTED PRIVATE KEY-----')
    expect(privateKey()).toHaveAccessibleDescription(/Tick the box below/)
    await click('Add revocation list')
    await click('Queue changes')
    expect(field('Revocation list')).toHaveAccessibleDescription('Paste the list, or remove it.')
    expect(queuedOps()).toEqual([])
  })

  it('changes a CA and removes its key', async () => {
    await openForm('Edit CA root', 'Description')
    await userEvent.clear(field('Description'))
    await click('Remove Private key')
    await click('Remove revocation list 1')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: caPath('root', 'description') },
      { op: 'delete', path: caPath('root', 'crl'), value: 'MIICone' },
      { op: 'delete', path: caPath('root', 'private') },
    ])
  })

  it('deletes a CA', async () => {
    renderWithProviders(<CAsPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete CA root' }))
    expect(queuedOps()).toEqual([{ op: 'delete', path: caPath('root') }])
  })
})
