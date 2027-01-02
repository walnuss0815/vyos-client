import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders, routerHas } from '../../test/testUtils'
import NtpPage from './NtpPage'

const SERVICE = {
  ntp: {
    server: { '0.pool.ntp.org': { pool: {}, prefer: {} }, '192.0.2.1': {} },
    'allow-client': { address: '192.0.2.0/24' },
  },
}
const PATH = ['service', 'ntp']

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const check = (name: string) => userEvent.click(screen.getByRole('checkbox', { name }))
const drawer = () => within(screen.getByRole('dialog'))
const queueDrawer = () => userEvent.click(drawer().getByRole('button', { name: 'Queue changes' }))
const row = (name: RegExp) => screen.getByRole('row', { name })
const load = (data: unknown) =>
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({ data: new URL(request.url).searchParams.get('path') === 'service' ? data : {} }),
    ),
  )

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load(SERVICE)
})

describe('NtpPage', () => {
  it('lists the servers and shows the settings', async () => {
    renderWithProviders(<NtpPage />)
    expect(await screen.findByRole('row', { name: /0\.pool\.ntp\.org pool, preferred/ })).toBeInTheDocument()
    expect(screen.getByText('192.0.2.0/24')).toBeInTheDocument()
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<NtpPage />)
    expect(await screen.findByText(/failed to load service configuration/i)).toBeInTheDocument()
  })

  it('adds a server with options', async () => {
    renderWithProviders(<NtpPage />)
    await screen.findByText('192.0.2.1')
    await click('Add server')
    await queueDrawer()
    expect(field('Server')).toHaveAccessibleDescription('Enter a name.')
    await fill(field('Server'), '192.0.2.1')
    expect(field('Server')).toHaveAccessibleDescription('192.0.2.1 already exists. Enter another one.')
    await fill(field('Server'), 'time.example.com')
    await check('Encrypted with NTS')
    // VyOS rejects it unless PTP is on for the whole service.
    expect(screen.queryByRole('checkbox', { name: 'Over PTP' })).not.toBeInTheDocument()
    await queueDrawer()
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'server', 'time.example.com'] },
      { op: 'set', path: [...PATH, 'server', 'time.example.com', 'nts'] },
    ])
    expect(row(/time\.example\.com New NTS/)).toBeInTheDocument()
  })

  it('sets how often a server is asked', async () => {
    renderWithProviders(<NtpPage />)
    await screen.findByText('192.0.2.1')
    await click('Edit NTP server 192.0.2.1')
    await click('Time between requests')
    await fill(field('Shortest'), '12')
    expect(screen.getByText('4096 seconds')).toBeInTheDocument()
    expect(screen.getByText('Enter a number that is not lower than the shortest.')).toBeInTheDocument()
    await fill(field('Longest'), '14')
    await check('Finer time values')
    await queueDrawer()
    const base = [...PATH, 'server', '192.0.2.1']
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...base, 'extfield-f323'] },
      { op: 'set', path: [...base, 'minpoll'], value: '12' },
      { op: 'set', path: [...base, 'maxpoll'], value: '14' },
    ])
  })

  it('measures the time in the network card, and drops the PTP port with PTP', async () => {
    load({ ntp: { ptp: { port: '320' } } })
    renderWithProviders(<NtpPage />)
    expect(await screen.findByRole('textbox', { name: 'PTP port' })).toHaveValue('320')
    await check('Allow PTP packets')
    await click('Time measured by the network card')
    expect(screen.getByText(/the NTP service stops working/)).toBeInTheDocument()
    await click('Add interface')
    await fill(choice('Interface'), 'all')
    await userEvent.selectOptions(choice('Received packets'), 'ntp')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: [...PATH, 'ptp'] },
      { op: 'set', path: [...PATH, 'timestamp', 'interface', 'all', 'receive-filter'], value: 'ntp' },
    ])
  })

  it('changes and deletes servers', async () => {
    renderWithProviders(<NtpPage />)
    await screen.findByText('192.0.2.1')
    await click('Edit NTP server 0.pool.ntp.org')
    expect(field('Server')).toHaveAttribute('readonly')
    await check('Preferred')
    await queueDrawer()
    await click('Delete NTP server 192.0.2.1')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: [...PATH, 'server', '0.pool.ntp.org', 'prefer'] },
      { op: 'delete', path: [...PATH, 'server', '192.0.2.1'] },
    ])
  })

  it('queues settings, and allows one listen address of each family', async () => {
    renderWithProviders(<NtpPage />)
    await screen.findByText('192.0.2.1')
    await userEvent.type(choice('Listen addresses'), '192.0.2.1,192.0.2.2,')
    expect(choice('Listen addresses')).toHaveAccessibleDescription('Enter at most one IPv4 and one IPv6 address.')
    await click('Remove 192.0.2.2')
    await userEvent.selectOptions(choice('Leap seconds'), 'smear')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'listen-address'], value: '192.0.2.1', additive: true },
      { op: 'set', path: [...PATH, 'leap-second'], value: 'smear' },
    ])
  })

  it('can be switched on', async () => {
    load({})
    renderWithProviders(<NtpPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Switch on NTP' }))
    expect(queuedOps()).toEqual([{ op: 'set', path: PATH }])
    expect(screen.getAllByRole('button', { name: 'Add server' })).toHaveLength(2)
  })

  it('shows whether the clock is in sync, and the state of each server', async () => {
    load({ ntp: { server: { 'time.example.com': {}, '192.0.2.1': { noselect: {} }, 'pool.example.com': { pool: {} } } } })
    server.use(
      http.get('/api/service/ntp/status', () =>
        HttpResponse.json({
          state: 'synced',
          source: 'a.pool.example.net',
          sources: [
            { name: 'a.pool.example.net', state: 'current' },
            { name: 'time.example.com', state: 'wrong' },
            { name: '192.0.2.1', state: 'unusable' },
            { name: 'b.long-name-of-a.pool.ex', truncated: true, state: 'combined' },
          ],
        }),
      ),
    )
    renderWithProviders(<NtpPage />)
    expect(await screen.findByText('In sync')).toBeInTheDocument()
    expect(row(/^time\.example\.com Wrong time/)).toBeInTheDocument()
    // Its state would be a problem for any other server.
    expect(row(/^192\.0\.2\.1 only watched Only watched/)).toBeInTheDocument()
    expect(within(row(/^pool\.example\.com/)).getAllByRole('cell')[2]).toBeEmptyDOMElement()
    expect(row(/^a\.pool\.example\.net Current source/)).toBeInTheDocument()
    expect(row(/^b\.long-name-of-a\.pool\.ex… Also used/)).toBeInTheDocument()
  })

  it('does not take unknown words for a problem', async () => {
    server.use(http.get('/api/service/ntp/status', () => HttpResponse.json({ state: '', sources: [] })))
    renderWithProviders(<NtpPage />)
    expect(await screen.findByText('Unknown')).toBeInTheDocument()
  })

  it('stays usable without the status', async () => {
    server.use(http.get('/api/service/ntp/status', () => HttpResponse.json({ error: 'x' }, { status: 502 })))
    renderWithProviders(<NtpPage />)
    expect(await screen.findByText('Failed to load the NTP status.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add server' })).toBeInTheDocument()
  })
})

describe('NtpPage on VyOS 2025.11', () => {
  const ntp = ['allow-client address', 'interface', 'leap-second', 'listen-address', 'vrf']
  const ofServer = ['noselect', 'nts', 'pool', 'prefer']
  beforeEach(() =>
    routerHas([...ntp, ...ofServer.map((option) => `server * ${option}`)].map((option) => `service ntp ${option}`)),
  )

  it('has only the settings that it knows', async () => {
    renderWithProviders(<NtpPage />)
    await screen.findByText('192.0.2.1')
    const form = within(screen.getByRole('form', { name: 'NTP settings' }))
    expect(form.getAllByRole('group').map((group) => group.querySelector('legend')?.textContent)).toEqual([
      'Time for other devices',
    ])
    expect(form.getAllByRole('combobox').map((input) => (input as HTMLInputElement).labels?.[0].textContent)).toEqual([
      'Allowed clients',
      'Listen addresses',
      'Listen interface',
      'VRF',
      'Leap seconds',
    ])
    expect(form.queryByRole('textbox')).not.toBeInTheDocument()
    expect(form.queryByRole('checkbox')).not.toBeInTheDocument()
  })

  it('has only the options of a server that it knows', async () => {
    renderWithProviders(<NtpPage />)
    await screen.findByText('192.0.2.1')
    await click('Add server')
    expect(drawer().getAllByRole('checkbox').map((box) => (box as HTMLInputElement).labels?.[0].textContent)).toEqual([
      'Pool of servers',
      'Preferred',
      'Encrypted with NTS',
      'Only watch',
    ])
    expect(drawer().queryByText('Time between requests')).not.toBeInTheDocument()
    await fill(field('Server'), 'time.example.com')
    await queueDrawer()
    expect(queuedOps()).toEqual([{ op: 'set', path: [...PATH, 'server', 'time.example.com'] }])
  })
})
