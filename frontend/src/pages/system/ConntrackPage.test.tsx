import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import ConntrackPage from './ConntrackPage'

const SYSTEM = {
  conntrack: {
    modules: { ftp: {} },
    ignore: {
      ipv4: { rule: { 10: { protocol: 'udp', destination: { port: '53' }, description: 'DNS' } } },
      ipv6: { rule: { 20: { source: { group: { 'mac-group': 'PHONES' } } } } },
    },
    timeout: {
      custom: { ipv4: { rule: { 10: { protocol: { tcp: { established: '86400' } }, destination: { port: '22' } } } } },
    },
  },
}

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const text = (scope: HTMLElement, name: string) => within(scope).getByRole('textbox', { name })
const row = (section: string, content: RegExp) =>
  within(screen.getByRole('region', { name: section })).getByRole('row', { name: content })
const settings = () => screen.getByRole('form', { name: 'Connection tracking settings' })

beforeEach(async () => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({ data: new URL(request.url).searchParams.get('path') === 'system' ? SYSTEM : {} }),
    ),
    http.get('/api/system/connections', () => HttpResponse.json({ count: 1843 })),
  )
  renderWithProviders(<ConntrackPage />)
  // The first of these tests also loads the page, which takes longer.
  await screen.findByText(/^1,843 of at most/, {}, { timeout: 10_000 })
})

it('shows the connections above the settings, with the size of the table', () => {
  const panel = screen.getByRole('region', { name: 'Connections' })
  expect(panel).toHaveTextContent('1,843 of at most 262,144')
  expect(panel.compareDocumentPosition(settings()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(within(settings()).queryByText(/Connections right now/)).not.toBeInTheDocument()
})

it('warns about a table that is too small', async () => {
  const size = text(settings(), 'Connections at most')
  await fill(size, '1500')
  expect(screen.getByText(/has more connections than that right now/)).toBeInTheDocument()
  await fill(size, '500000')
  expect(screen.queryByText(/drops new connections, also those to this app/)).not.toBeInTheDocument()
  await fill(size, '0')
  expect(size).toHaveAccessibleDescription(/Enter a number from 1 to/)
})

it('says what the helper for SIP and logging cause', async () => {
  await userEvent.click(screen.getByRole('checkbox', { name: 'SIP' }))
  expect(screen.getByText(/calls without sound/)).toBeInTheDocument()
  await click('Log connections')
  expect(screen.queryByRole('checkbox', { name: 'Add start, end and duration' })).not.toBeInTheDocument()
  await userEvent.click(within(screen.getByRole('group', { name: 'Log new connections' })).getByRole('checkbox', { name: 'TCP' }))
  expect(screen.getByText(/thousands of them in an hour/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('checkbox', { name: 'Add start, end and duration' }))
  await userEvent.click(within(settings()).getByRole('button', { name: 'Queue changes' }))
  expect(queuedOps()).toEqual([
    { op: 'set', path: ['system', 'conntrack', 'log', 'timestamp'] },
    { op: 'set', path: ['system', 'conntrack', 'modules', 'sip'] },
    { op: 'set', path: ['system', 'conntrack', 'log', 'event', 'new', 'tcp'] },
  ])
})

it('lists the rules, and names an exception that matches everything', () => {
  expect(row('Timeouts for certain connections', /10/)).toHaveTextContent(/IPv4.*:22.*TCP.*open 86400 s/)
  expect(row("Traffic that isn't tracked", /DNS/)).toHaveTextContent(/IPv4.*:53.*udp/)
  expect(screen.getByText(/IPv6 exception 20 matches everything/)).toBeInTheDocument()
})

it('adds an exception, with the checks of VyOS', async () => {
  await click('Add IPv4 exception')
  const drawer = await screen.findByRole('dialog')
  expect(text(drawer, 'Rule number')).toHaveValue('20')
  expect(within(drawer).getByText(/tracks nothing at all/)).toBeInTheDocument()
  const protocol = within(drawer).getByRole('combobox', { name: 'Protocol' })
  await fill(protocol, 'tcp_udp')
  expect(protocol).toHaveAccessibleDescription(/another one for udp/)
  await fill(protocol, '!tcp')
  expect(protocol).toHaveAccessibleDescription(/doesn't accept !/)
  await fill(protocol, '')
  await userEvent.click(within(drawer).getByRole('button', { name: 'Destination' }))
  await fill(text(drawer, 'Port'), '443')
  expect(protocol).toHaveAccessibleDescription('Ports need tcp or udp.')
  await fill(protocol, 'tcp')
  expect(within(drawer).queryByText(/tracks nothing at all/)).not.toBeInTheDocument()
  await userEvent.click(within(drawer).getByRole('button', { name: 'Queue changes' }))
  const path = ['system', 'conntrack', 'ignore', 'ipv4', 'rule', '20']
  expect(queuedOps()).toEqual([
    { op: 'set', path: [...path, 'protocol'], value: 'tcp' },
    { op: 'set', path: [...path, 'destination', 'port'], value: '443' },
  ])
})

it('changes a timeout rule to another protocol', async () => {
  await click('Edit IPv4 timeout rule 10')
  const drawer = await screen.findByRole('dialog')
  await fill(text(drawer, 'Open'), '60')
  expect(within(drawer).getByText(/forgets connections that are quiet/)).toBeInTheDocument()
  await userEvent.click(within(drawer).getByRole('radio', { name: 'UDP' }))
  await fill(text(drawer, 'Both directions'), '600')
  await userEvent.click(within(drawer).getByRole('button', { name: 'Queue changes' }))
  const path = ['system', 'conntrack', 'timeout', 'custom', 'ipv4', 'rule', '10', 'protocol']
  expect(queuedOps()).toEqual([
    { op: 'set', path: [...path, 'udp'] },
    { op: 'set', path: [...path, 'udp', 'replied'], value: '600' },
    { op: 'delete', path: [...path, 'tcp'] },
  ])
  expect(row('Timeouts for certain connections', /10/)).toHaveTextContent(/Changed.*UDP.*both directions 600 s/)
})
