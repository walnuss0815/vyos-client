import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, it } from 'vitest'
import type { NATTranslation } from '../../lib/vyosApi'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import TranslationsPage from './TranslationsPage'

const OUTGOING: NATTranslation = {
  protocol: 'tcp',
  state: 'ESTABLISHED',
  source: '192.0.2.100:51544',
  destination: '198.51.100.7:443',
  translatedSource: '203.0.113.1:51544',
  expiresSeconds: 431999,
}
const INCOMING: NATTranslation = {
  protocol: 'tcp',
  state: 'SYN_SENT',
  source: '198.51.100.9:40000',
  destination: '203.0.113.1:443',
  translatedDestination: '192.0.2.20:8443',
  expiresSeconds: 60,
}
const BOTH: NATTranslation = {
  protocol: 'udp',
  state: '',
  source: '192.0.2.20:123',
  destination: '203.0.113.1:123',
  translatedSource: '192.0.2.1:123',
  translatedDestination: '192.0.2.10:123',
}
const load = (...translations: NATTranslation[]) =>
  server.use(http.get('/api/nat/translations', () => HttpResponse.json({ translations, listsTraffic: true })))
const headers = () => screen.getAllByRole('columnheader').map((header) => header.textContent?.replace(/[^\w ]/g, '').trim())
const rows = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent))
const sources = () => rows().map(([source]) => source?.split('→')[0])
const choose = (kind: string) => userEvent.click(screen.getByRole('radio', { name: kind }))

it('lists both ends of each connection by source, with the addresses after NAT', async () => {
  load(OUTGOING, INCOMING, BOTH)
  renderWithProviders(<TranslationsPage />)
  await screen.findByText('3 active translations')
  expect(headers()).toEqual(['Source', 'Destination', 'Protocol', 'State', 'Expires in'])
  expect(rows()).toEqual([
    ['192.0.2.20:123→ after NAT 192.0.2.1:123', '203.0.113.1:123→ after NAT 192.0.2.10:123', 'udp', '', ''],
    ['192.0.2.100:51544→ after NAT 203.0.113.1:51544', '198.51.100.7:443', 'tcp', 'ESTABLISHED', '4d 23h'],
    ['198.51.100.9:40000', '203.0.113.1:443→ after NAT 192.0.2.20:8443', 'tcp', 'SYN_SENT', '1m'],
  ])
  await userEvent.click(screen.getByRole('button', { name: /Destination/ }))
  expect(sources()).toEqual(['192.0.2.100:51544', '192.0.2.20:123', '198.51.100.9:40000'])
})

it('can show only those with a source or a destination translation', async () => {
  load(OUTGOING, INCOMING, BOTH)
  renderWithProviders(<TranslationsPage />)
  await screen.findByText('3 active translations')
  await choose('Source')
  expect(sources()).toEqual(['192.0.2.20:123', '192.0.2.100:51544'])
  expect(screen.getByText('2 active translations')).toBeInTheDocument()
  await choose('Destination')
  expect(sources()).toEqual(['192.0.2.20:123', '198.51.100.9:40000'])
  await choose('All')
  expect(sources()).toHaveLength(3)
})

it('shows the traffic of those that are counted', async () => {
  load(
    { ...OUTGOING, sent: { packets: 12, bytes: 1840 }, received: { packets: 0, bytes: 0 } },
    // Opened before the router started to count.
    BOTH,
  )
  renderWithProviders(<TranslationsPage />)
  await screen.findByText('2 active translations')
  expect(headers().slice(5)).toEqual(['Sent', 'Received'])
  expect(rows().map((row) => row.slice(5))).toEqual([
    ['', ''],
    ['12 (1.80\u00a0KB)', '0 (0\u00a0B)'],
  ])
  expect(screen.queryByText(/flow-accounting/)).not.toBeInTheDocument()
})

it('says how to count the traffic, instead of showing zeros', async () => {
  load(OUTGOING)
  renderWithProviders(<TranslationsPage />)
  expect(await screen.findByText(/set "system conntrack flow-accounting"/)).toBeInTheDocument()
  expect(headers()).not.toContain('Sent')
})

it("doesn't say so if this version of VyOS can't list it", async () => {
  server.use(http.get('/api/nat/translations', () => HttpResponse.json({ translations: [OUTGOING], listsTraffic: false })))
  renderWithProviders(<TranslationsPage />)
  await screen.findByText('1 active translation')
  expect(screen.queryByText(/flow-accounting/)).not.toBeInTheDocument()
  expect(headers()).not.toContain('Sent')
})

it('shows marks and zones only if there are any', async () => {
  load({ ...OUTGOING, mark: '255' }, { ...INCOMING, zone: '100' })
  renderWithProviders(<TranslationsPage />)
  await screen.findByText('2 active translations')
  expect(headers().slice(5)).toEqual(['Mark', 'Zone'])
  expect(rows().map((row) => row.slice(5))).toEqual([
    ['255', ''],
    ['', '100'],
  ])
})

it('shows the first 200, and finds the others by both ends, protocol or state', async () => {
  load(
    ...Array.from({ length: 300 }, (_, i) => ({ ...OUTGOING, source: `10.0.0.1:${1000 + i}` })),
    {
      protocol: 'udplite',
      state: 'CLOSE',
      source: '10.9.0.1:51820',
      destination: '198.51.100.200:53',
      translatedSource: '203.0.113.7:1024',
      translatedDestination: '192.0.2.53:5353',
    },
  )
  renderWithProviders(<TranslationsPage />)
  await screen.findByText('301 active translations')
  expect(rows()).toHaveLength(200)
  for (const text of ['10.9.', '100.200', '113.7:', ':5353', 'UDPlite', 'close']) {
    await fill(screen.getByRole('searchbox', { name: 'Filter' }), text)
    expect(sources()).toEqual(['10.9.0.1:51820'])
  }
})

it('says that there are none', async () => {
  load(OUTGOING)
  const { unmount } = renderWithProviders(<TranslationsPage />)
  await screen.findByText('1 active translation')
  await choose('Destination')
  expect(screen.getByText('No active destination translations now.')).toBeInTheDocument()
  unmount()

  load()
  renderWithProviders(<TranslationsPage />)
  expect(await screen.findByText('No active translations now.')).toBeInTheDocument()
  expect(screen.queryByText(/flow-accounting/)).not.toBeInTheDocument()
})

it('says that they could not be loaded, and tries again', async () => {
  server.use(http.get('/api/nat/translations', () => HttpResponse.json({ error: 'x' }, { status: 502 })))
  renderWithProviders(<TranslationsPage />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load the NAT translations.')
  expect(screen.queryByRole('table')).not.toBeInTheDocument()

  load(OUTGOING)
  await userEvent.click(screen.getByRole('button', { name: 'Refresh' }))
  expect(await screen.findByText('1 active translation')).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})
