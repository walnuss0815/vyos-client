import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, it } from 'vitest'
import { invalidateConfigQueries } from '../../lib/invalidateConfigQueries'
import type { NATTranslation, NATTranslations } from '../../lib/vyosApi'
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

/** Answers with these, and collects what was asked. */
function answer(translations: NATTranslation[], rest: Partial<NATTranslations> = {}) {
  const requests: unknown[] = []
  server.use(
    http.post('/api/nat/translations', async ({ request }) => {
      expect(new URL(request.url).search).toBe('')
      requests.push(await request.json())
      return HttpResponse.json({
        tracked: 1200,
        total: translations.length,
        translations,
        listsTraffic: true,
        countsTraffic: false,
        ...rest,
      })
    }),
  )
  return requests
}
const show = () => userEvent.click(screen.getByRole('button', { name: 'Show translations' }))
const address = () => screen.getByRole('textbox', { name: 'Address' })
const headers = () => screen.getAllByRole('columnheader').map((header) => header.textContent?.replace(/[^\w ]/g, '').trim())
const rows = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent))
const sources = () => rows().map(([source]) => source?.split('→')[0])
const choose = (kind: string) => userEvent.click(screen.getByRole('radio', { name: kind }))

it('asks VyOS only on request', async () => {
  const requests = answer([OUTGOING])
  const { queryClient } = renderWithProviders(<TranslationsPage />)
  await choose('Source')
  await fill(address(), '192.0.2.100')
  expect(requests).toEqual([])
  await show()
  await screen.findByText('1 active translation')
  expect(requests).toHaveLength(1)

  // A commit makes the list outdated, but doesn't load it again.
  act(() => invalidateConfigQueries(queryClient))
  expect(await screen.findByRole('button', { name: 'Show translations' })).toBeInTheDocument()
  expect(screen.queryByRole('table')).not.toBeInTheDocument()
  expect(requests).toHaveLength(1)
})

it('lists both ends of each connection by source, with the addresses after NAT', async () => {
  answer([OUTGOING, INCOMING, BOTH])
  renderWithProviders(<TranslationsPage />)
  await show()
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

it('lets the backend filter by kind and address', async () => {
  const requests = answer([OUTGOING])
  renderWithProviders(<TranslationsPage />)
  await show()
  await screen.findByRole('table')

  // The table never shows something else than what the filter says.
  await choose('Destination')
  expect(screen.queryByRole('table')).not.toBeInTheDocument()
  await show()
  await screen.findByRole('table')
  await fill(address(), ' 192.0.2.20 ')
  expect(screen.queryByRole('table')).not.toBeInTheDocument()
  await userEvent.type(address(), '{Enter}')
  await screen.findByRole('table')
  expect(requests).toEqual([{}, { kind: 'destination' }, { kind: 'destination', address: '192.0.2.20' }])
})

it('lets the backend filter by port and protocol too', async () => {
  const requests = answer([OUTGOING])
  renderWithProviders(<TranslationsPage />)
  await fill(screen.getByRole('textbox', { name: 'Port' }), '443')
  await fill(screen.getByRole('combobox', { name: 'Protocol' }), 'tcp')
  await show()
  await screen.findByRole('table')
  await fill(screen.getByRole('textbox', { name: 'Port' }), '65536')
  expect(screen.getByRole('textbox', { name: 'Port' })).toBeInvalid()
  expect(screen.queryByRole('table')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Show translations' })).toBeDisabled()
  expect(requests).toEqual([{ port: 443, protocol: 'tcp' }])
})

it.each(['example.com', '192.0.2.0/24', '2001:db8::1'])("doesn't ask for %s", async (text) => {
  const requests = answer([])
  renderWithProviders(<TranslationsPage />)
  await fill(address(), text)
  expect(address()).toBeInvalid()
  expect(screen.getByRole('button', { name: 'Show translations' })).toBeDisabled()
  await userEvent.type(address(), '{Enter}')
  expect(requests).toEqual([])
})

it('says how many there are if it gets only some of them', async () => {
  answer([OUTGOING, INCOMING], { total: 50_000 })
  renderWithProviders(<TranslationsPage />)
  await show()
  expect(
    await screen.findByText('50,000 active translations, only 2 of them are shown. Use the filters to find others.'),
  ).toBeInTheDocument()
})

it('shows the traffic of those that are counted', async () => {
  answer(
    [
      { ...OUTGOING, sent: { packets: 12, bytes: 1840 }, received: { packets: 0, bytes: 0 } },
      // Opened before the router started to count.
      BOTH,
    ],
    { countsTraffic: true },
  )
  renderWithProviders(<TranslationsPage />)
  await show()
  await screen.findByText('2 active translations')
  expect(headers().slice(5)).toEqual(['Sent', 'Received'])
  expect(rows().map((row) => row.slice(5))).toEqual([
    ['', ''],
    ['12 (1.80\u00a0KB)', '0 (0\u00a0B)'],
  ])
  expect(screen.queryByText(/doesn't count the traffic/)).not.toBeInTheDocument()
})

it('says how to count the traffic, instead of showing zeros', async () => {
  answer([OUTGOING])
  renderWithProviders(<TranslationsPage />)
  await show()
  expect(await screen.findByText(/doesn't count the traffic/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Connection Tracking' })).toHaveAttribute('href', '/system/conntrack')
  expect(headers()).not.toContain('Sent')
})

it("doesn't say so if this version of VyOS can't list it", async () => {
  answer([OUTGOING], { listsTraffic: false })
  renderWithProviders(<TranslationsPage />)
  await show()
  await screen.findByText('1 active translation')
  expect(screen.queryByText(/doesn't count the traffic/)).not.toBeInTheDocument()
  expect(headers()).not.toContain('Sent')
})

it('tells apart whether VyOS tracks no connections or translates none', async () => {
  answer([])
  renderWithProviders(<TranslationsPage />)
  await show()
  expect(await screen.findByText('No active translations found.')).toBeInTheDocument()
  expect(screen.queryByText(/doesn't count the traffic|VyOS tracks no/)).not.toBeInTheDocument()

  answer([], { tracked: 0, listsTraffic: false })
  await userEvent.click(screen.getByRole('button', { name: 'Refresh' }))
  expect(await screen.findByText(/^VyOS tracks no IPv4 connections at the moment\./)).toBeInTheDocument()
  expect(screen.queryByText('No active translations found.')).not.toBeInTheDocument()
})

it('says that they could not be loaded, and tries again', async () => {
  server.use(http.post('/api/nat/translations', () => HttpResponse.json({ error: 'x' }, { status: 502 })))
  renderWithProviders(<TranslationsPage />)
  await show()
  expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load the NAT translations.')
  expect(screen.queryByRole('table')).not.toBeInTheDocument()

  answer([OUTGOING])
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('1 active translation')).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})
