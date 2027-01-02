import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import DnsDomainPage from './DnsDomainPage'
import DnsDomainsPage from './DnsDomainsPage'

const FORWARDING = {
  'listen-address': '192.0.2.1',
  'allow-from': '192.0.2.0/24',
  domain: { 'both.example': { 'name-server': { '192.0.2.53': {} } } },
  'authoritative-domain': {
    'example.com': {
      records: {
        a: { nas: { address: '192.0.2.10' }, any: { address: '192.0.2.99', disable: {} } },
        txt: { 'default._domainkey': { value: 'v=DKIM1; p=old' } },
      },
    },
    'home.lan': { records: { a: { tv: { address: '192.0.2.20' } } } },
    'both.example': { records: { a: { x: { address: '192.0.2.30' } } } },
  },
}
const OWN = ['service', 'dns', 'forwarding', 'authoritative-domain']

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const click = async (name: string) => userEvent.click(await screen.findByRole('button', { name }))
const queueDrawer = () =>
  userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Queue changes' }))
const load = (forwarding?: unknown) =>
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: { dns: { forwarding } } })))

const open = (route: string) =>
  renderWithProviders(
    <Routes>
      <Route path="/service/dns-forwarding/records" element={<DnsDomainsPage />} />
      <Route path="/service/dns-forwarding/records/:name" element={<DnsDomainPage />} />
    </Routes>,
    { route: `/service/dns-forwarding/records${route}` },
  )

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load(FORWARDING)
})

it('lists the domains and opens one', async () => {
  open('')
  expect(await screen.findByRole('row', { name: /example\.com 3/ })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('link', { name: 'example.com' }))
  expect(await screen.findByRole('row', { name: /^\*\.example\.com Disabled A 192\.0\.2\.99 300\ss/ })).toBeInTheDocument()
})

it('gives a device a name in a new domain', async () => {
  open('')
  await click('Add record')
  await fill(choice('Domain'), 'example.org')
    expect(screen.getByText(/Names of example\.org without a record here then don't exist/)).toBeInTheDocument()
  await queueDrawer()
  expect(field('Name')).toHaveAccessibleDescription(/Enter a name/)
  await fill(field('Name'), 'nas')
  expect(screen.getByText('Devices ask for nas.example.org')).toBeInTheDocument()
  await userEvent.type(choice('Addresses'), 'fd00::1,')
  expect(screen.getByText(/choose the type AAAA/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Remove fd00::1' }))
  await userEvent.type(choice('Addresses'), '192.0.2.40,')
  await queueDrawer()
  expect(queuedOps()).toEqual([
    { op: 'set', path: [...OWN, 'example.org', 'records', 'a', 'nas', 'address'], value: '192.0.2.40', additive: true },
  ])
  expect(await screen.findByRole('row', { name: /example\.org New 1/ })).toBeInTheDocument()
})

it('replaces a single name without the note about the domain', async () => {
  open('')
  await click('Add record')
  await fill(choice('Domain'), 'www.example.org')
  await userEvent.selectOptions(choice('Record for'), 'The domain itself')
  expect(screen.queryByText(/without a record here then don't exist/)).not.toBeInTheDocument()
  await userEvent.type(choice('Addresses'), '192.0.2.40,')
  await queueDrawer()
  expect(queuedOps()[0].path).toEqual([...OWN, 'www.example.org', 'records', 'a', '@', 'address'])
})

it('adds a wildcard only for addresses', async () => {
  open('/home.lan')
  await click('Add record')
  await userEvent.selectOptions(choice('Record for'), 'All other names')
  await userEvent.selectOptions(choice('Type'), 'CNAME')
  expect(within(choice('Record for')).queryByText('All other names')).not.toBeInTheDocument()
  await userEvent.selectOptions(choice('Type'), 'AAAA')
  await userEvent.selectOptions(choice('Record for'), 'All other names')
  await userEvent.type(choice('Addresses'), 'fd00::1,')
  await queueDrawer()
  expect(queuedOps()).toEqual([
    { op: 'set', path: [...OWN, 'home.lan', 'records', 'aaaa', 'any', 'address'], value: 'fd00::1', additive: true },
  ])
})

it('suggests names that have an address', async () => {
  load({
    ...FORWARDING,
    'authoritative-domain': {
      'home.lan': { records: { a: { nas: { address: '192.0.2.10' } }, aaaa: { nas: { address: 'fd00::10' } } } },
    },
  })
  open('/home.lan')
  await click('Add record')
  await userEvent.selectOptions(choice('Type'), 'CNAME')
  await fill(field('Name'), 'files')
  await userEvent.type(choice('Target'), 'na')
  await userEvent.click(screen.getByRole('option', { name: 'nas.home.lan' }))
  await queueDrawer()
  expect(queuedOps()).toEqual([
    { op: 'set', path: [...OWN, 'home.lan', 'records', 'cname', 'files', 'target'], value: 'nas.home.lan' },
  ])
})

it('refuses a record that exists', async () => {
  open('/example.com')
  await click('Add record')
  await fill(field('Name'), 'nas')
  expect(screen.getByText(/already a record of this type for nas\.example\.com/)).toBeInTheDocument()
})

it('changes a record', async () => {
  open('/example.com')
  await click('Edit A record nas.example.com')
  await fill(field('Remembered for (seconds)'), '60')
  await userEvent.click(screen.getByRole('checkbox', { name: 'Disable this record' }))
  await queueDrawer()
  const path = [...OWN, 'example.com', 'records', 'a', 'nas']
  expect(queuedOps()).toEqual([
    { op: 'set', path: [...path, 'ttl'], value: '60' },
    { op: 'set', path: [...path, 'disable'] },
  ])
})

it('keeps commas in a text', async () => {
  open('/home.lan')
  await click('Add record')
  await userEvent.selectOptions(choice('Type'), 'TXT')
  await userEvent.selectOptions(choice('Record for'), 'The domain itself')
  await userEvent.type(choice('Texts'), 'one, two{Enter}')
  await queueDrawer()
  expect(queuedOps().map(({ value }) => value)).toEqual(['one, two'])
})

it('deletes the domain with its last record', async () => {
  open('/home.lan')
  await click('Delete A record tv.home.lan')
  expect(queuedOps()).toEqual([{ op: 'delete', path: [...OWN, 'home.lan'] }])
  // The page of a deleted domain only offers to restore it.
  await click('Restore own domain home.lan')
  expect(queuedOps()).toEqual([])
})

it('deletes one of several records, and disables the domain', async () => {
  open('/example.com')
  await click('Delete A record nas.example.com')
  await click('Disable own domain example.com')
  expect(queuedOps()).toEqual([
    { op: 'delete', path: [...OWN, 'example.com', 'records', 'a', 'nas'] },
    { op: 'set', path: [...OWN, 'example.com', 'disable'] },
  ])
  expect(screen.getByRole('button', { name: 'Enable own domain example.com' })).toBeInTheDocument()
})

it('says that the records of a forwarded domain are not used', async () => {
  open('/both.example')
  expect(await screen.findByText(/records of both\.example are not used/)).toBeInTheDocument()
})

it('says when a domain has no records left', async () => {
  load({ 'listen-address': '192.0.2.1', 'authoritative-domain': { 'home.lan': { records: {} } } })
  open('/home.lan')
  expect(await screen.findByText(/no name of this domain exists/)).toBeInTheDocument()
})

it('needs DNS forwarding', async () => {
  load()
  open('')
  expect(await screen.findByRole('link', { name: 'Switch it on' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Add record' })).not.toBeInTheDocument()
})

it('filters hundreds of records', async () => {
  const a = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`host${i}`, { address: `10.0.${i >> 8}.${i & 255}` }]))
  load({ 'listen-address': '192.0.2.1', 'authoritative-domain': { 'home.lan': { records: { a } } } })
  open('/home.lan')
  expect(await screen.findByText(/first 200 of 300/)).toBeInTheDocument()
  await fill(screen.getByRole('searchbox', { name: 'Filter' }), '10.0.1.43')
  expect(screen.getAllByRole('row')).toHaveLength(2)
  expect(screen.getByText('host299.home.lan')).toBeInTheDocument()
}, 20_000)

it('disables and enables a record and a domain without their forms', async () => {
  open('/example.com')
  await click('Disable A record nas.example.com')
  await click('Enable A record *.example.com')
  expect(queuedOps()).toEqual([
    { op: 'set', path: [...OWN, 'example.com', 'records', 'a', 'nas', 'disable'] },
    { op: 'delete', path: [...OWN, 'example.com', 'records', 'a', 'any', 'disable'] },
  ])
})

it('disables a domain in the list of domains', async () => {
  open('')
  await click('Disable own domain home.lan')
  expect(queuedOps()).toEqual([{ op: 'set', path: [...OWN, 'home.lan', 'disable'] }])
})
