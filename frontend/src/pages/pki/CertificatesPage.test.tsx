import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import CertificatesPage from './CertificatesPage'

const PKI = {
  certificate: {
    vyos: { acme: { 'domain-name': ['vyos.example.com'], email: 'admin@example.com' } },
    syslog: { description: 'For syslog', certificate: 'MIIB', private: { key: '••••••••' }, revoke: {} },
  },
}
const certPath = (name: string, ...rest: string[]) => ['pki', 'certificate', name, ...rest]

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const domains = () => screen.getByRole('combobox', { name: 'Domains' })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: PKI })))
})

async function openForm(button: string, focus: string) {
  renderWithProviders(<CertificatesPage />)
  await userEvent.click(await screen.findByRole('button', { name: button }))
  await waitFor(() => expect(field(focus)).toHaveFocus())
}

describe('CertificatesPage', () => {
  it('lists the certificates', async () => {
    renderWithProviders(<CertificatesPage />)
    await screen.findByText('vyos')
    const rows = screen.getAllByRole('row').slice(1)
    expect(rows.map((row) => within(row).getAllByRole('cell').slice(0, -1).map((cell) => cell.textContent))).toEqual([
      ['syslogRevokedPrivate key', 'For syslog', '', ''],
      ['vyos', '', 'vyos.example.com', ''],
    ])
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<CertificatesPage />)
    expect(await screen.findByText(/failed to load pki configuration/i)).toBeInTheDocument()
  })

  it('adds a certificate with its key', async () => {
    await openForm('Add certificate', 'Name')
    await fill(field('Name'), 'web')
    await fill(field('Certificate'), 'MIIBweb=')
    await fill(screen.getByLabelText('Private key'), 'MIIEweb=')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: certPath('web', 'certificate'), value: 'MIIBweb=' },
      { op: 'set', path: certPath('web', 'private', 'key'), value: 'MIIEweb=' },
    ])
  })

  // The old form had no field for the domain, so VyOS rejected the commit.
  it('adds an ACME certificate, which needs a domain and an email address', async () => {
    await openForm('Add certificate', 'Name')
    await fill(field('Name'), 'web')
    await click('Request it automatically (ACME)')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'RSA key size' }), '4096')
    await click('Queue changes')
    expect(domains()).toHaveAccessibleDescription('Enter at least one domain.')
    expect(field('Email')).toHaveAccessibleDescription('Enter an email address.')

    await fill(domains(), '*.example.com')
    expect(domains()).toHaveAccessibleDescription(/without a wildcard/)
    await click('Remove *.example.com')
    await userEvent.type(domains(), 'a.example.com{Enter}b.example.com')
    await fill(field('Email'), 'admin@example')
    expect(field('Email')).toHaveAccessibleDescription(/^Enter an address like/)
    await fill(field('Email'), 'admin@example.com')
    await fill(field('Server'), 'acme.example.com')
    expect(field('Server')).toHaveAccessibleDescription(/starts with https/)
    await userEvent.clear(field('Server'))
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: certPath('web', 'acme', 'domain-name'), value: 'a.example.com', additive: true },
      { op: 'set', path: certPath('web', 'acme', 'domain-name'), value: 'b.example.com', additive: true },
      { op: 'set', path: certPath('web', 'acme', 'email'), value: 'admin@example.com' },
      { op: 'set', path: certPath('web', 'acme', 'rsa-key-size'), value: '4096' },
    ])
  })

  it('switches from ACME to a pasted certificate', async () => {
    await openForm('Edit certificate vyos', 'Description')
    await fill(field('Certificate'), 'MIIBnew=')
    await click('Remove vyos.example.com')
    await userEvent.clear(field('Email'))
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: certPath('vyos', 'certificate'), value: 'MIIBnew=' },
      { op: 'delete', path: certPath('vyos', 'acme') },
    ])
  })

  it('deletes a certificate', async () => {
    renderWithProviders(<CertificatesPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete certificate vyos' }))
    expect(queuedOps()).toEqual([{ op: 'delete', path: certPath('vyos') }])
  })
})
