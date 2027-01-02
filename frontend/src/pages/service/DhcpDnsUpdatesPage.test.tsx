import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { MASK_PLACEHOLDER } from '../../lib/masking'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import DhcpDnsUpdatesPage from './DhcpDnsUpdatesPage'

const PATH = ['service', 'dhcp-server', 'dynamic-dns-update']
const UPDATES = {
  'qualifying-suffix': 'lan.example.com',
  'tsig-key': { updates: { algorithm: 'sha256', secret: MASK_PLACEHOLDER } },
  'forward-domain': {
    'lan.example.com.': { 'key-name': 'updates', 'dns-server': { 1: { address: '192.0.2.53', port: '5353' } } },
  },
}

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const drawer = () => within(screen.getByRole('dialog'))
const queueDrawer = () => userEvent.click(drawer().getByRole('button', { name: 'Queue changes' }))
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const load = (updates?: unknown) =>
  server.use(
    http.get('/api/config/tree', () =>
      HttpResponse.json({ data: { 'dhcp-server': { 'dynamic-dns-update': updates, 'shared-network-name': { LAN: {} } } } }),
    ),
  )

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load(UPDATES)
})

describe('DhcpDnsUpdatesPage', () => {
  it('is switched on, and changes its settings', async () => {
    load()
    renderWithProviders(<DhcpDnsUpdatesPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Switch on DNS updates' }))
    expect(queuedOps()).toEqual([{ op: 'set', path: PATH }])
    await fill(field('Domain for the names'), 'lan.example.com')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Make up names' }), 'always')
    await click('Queue changes')
    expect(queuedOps().slice(1)).toEqual([
      { op: 'set', path: [...PATH, 'qualifying-suffix'], value: 'lan.example.com' },
      { op: 'set', path: [...PATH, 'replace-client-name'], value: 'always' },
    ])
  })

  it('adds a zone with a dot at its end', async () => {
    renderWithProviders(<DhcpDnsUpdatesPage />)
    expect(await screen.findByRole('row', { name: /lan.example.com. 192.0.2.53 port 5353 updates/ })).toBeInTheDocument()
    await click('Add zone for names')
    await fill(field('Zone'), 'lan.example.com')
    expect(field('Zone')).toHaveAccessibleDescription('lan.example.com already exists. Enter another one.')
    await fill(field('Zone'), 'wifi.example.com')
    await queueDrawer()
    expect(field('Address')).toHaveAccessibleDescription('Enter an address.')
    await click('Remove server 1')
    expect(screen.getByText(/sends no updates at all/)).toBeInTheDocument()
    await click('Add server')
    await fill(field('Address'), '192.0.2.53')
    await queueDrawer()
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'forward-domain', 'wifi.example.com.', 'dns-server', '1', 'address'], value: '192.0.2.53' },
    ])
  })

  it('points out a zone that the server ignores', async () => {
    load({ 'reverse-domain': { '2.0.192.in-addr.arpa': {} } })
    renderWithProviders(<DhcpDnsUpdatesPage />)
    expect(await screen.findByRole('row', { name: /2.0.192.in-addr.arpa Never used/ })).toBeInTheDocument()
    expect(screen.getByText(/ignores zones without a dot at the end/)).toBeInTheDocument()
  })

  it('never shows or sends a masked secret', async () => {
    renderWithProviders(<DhcpDnsUpdatesPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Edit DNS update key updates' }))
    expect(screen.getByLabelText(/^Secret/)).toHaveValue('')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: /Algorithm/ }), 'sha512')
    await queueDrawer()
    expect(queuedOps()).toEqual([{ op: 'set', path: [...PATH, 'tsig-key', 'updates', 'algorithm'], value: 'sha512' }])
    expect(document.body.innerHTML).not.toContain(MASK_PLACEHOLDER)
  })

  it('needs a secret in Base64 for a new key', async () => {
    renderWithProviders(<DhcpDnsUpdatesPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Add key' }))
    await fill(field('Name'), 'other')
    await queueDrawer()
    expect(screen.getByText('Enter the secret.')).toBeInTheDocument()
    await fill(screen.getByLabelText(/^Secret/), 'abc')
    expect(screen.getByText(/Enter the key as the DNS server shows it/)).toBeInTheDocument()
    await fill(screen.getByLabelText(/^Secret/), 'YWJj')
    await queueDrawer()
    expect(queuedOps().at(-1)).toEqual({ op: 'set', path: [...PATH, 'tsig-key', 'other', 'secret'], value: 'YWJj' })
    expect(document.body.innerHTML).not.toContain('YWJj')
  })

  it('says why VyOS rejects the deletion of a key that is in use', async () => {
    renderWithProviders(<DhcpDnsUpdatesPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete DNS update key updates' }))
    expect(screen.getByText(/zone lan.example.com. uses the key updates, which doesn't exist/)).toBeInTheDocument()
  })
})
