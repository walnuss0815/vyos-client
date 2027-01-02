import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import BabelPage from './BabelPage'
import RipngPage from './RipngPage'
import RipPage from './RipPage'
import RpkiPage from './RpkiPage'

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
// An empty list has its add button twice.
const click = async (name: string) => userEvent.click((await screen.findAllByRole('button', { name }))[0])
const queueDrawer = () =>
  userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Queue changes' }))
const text = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const rowsOf = async (name: string) =>
  within(await screen.findByRole('region', { name }))
    .getAllByRole('row')
    .slice(1)
    .map((row) => row.textContent)
const neighbors = (protocol: string, neighbors: object[]) =>
  server.use(http.get(`/api/protocols/${protocol}/neighbors`, () => HttpResponse.json({ neighbors })))

function load(config: Record<string, unknown>) {
  const data: Record<string, unknown> = { interfaces: { ethernet: { eth0: {}, eth1: {} } }, policy: {}, ...config }
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      const path = new URL(request.url).searchParams.get('path')
      return HttpResponse.json({ data: path ? (data[path] ?? null) : data })
    }),
  )
}

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
})

describe('RIP', () => {
  const rip = (...path: string[]) => ['protocols', 'rip', ...path]

  it('shows the neighbors and interfaces', async () => {
    load({
      protocols: {
        rip: { interface: { eth0: {}, eth1: { authentication: { md5: { '1': { password: '••••••••' } } }, send: { version: '1' } } } },
      },
    })
    neighbors('rip', [{ address: '192.0.2.2', badPackets: 1214, badRoutes: 0, lastHeard: '00:00:04' }])
    renderWithProviders(<RipPage />)
    expect(await rowsOf('Interfaces')).toEqual(['eth0none', 'eth1MD5 keyssends version 1'])
    await screen.findByText('192.0.2.2')
    expect(await rowsOf('Live status')).toEqual(['192.0.2.200:00:04 ago1,2140'])
  })

  it('warns before neighbors are lost', async () => {
    load({ protocols: { rip: { interface: { eth0: { authentication: { md5: { '1': { password: '••••••••' } } } } } } } })
    renderWithProviders(<RipPage />)
    await click('Delete RIP interface eth0')
    expect(screen.getByRole('dialog')).toHaveTextContent('The routes from RIP routers on eth0 are gone.')
    await click('Cancel')
    await click('Edit RIP interface eth0')
    expect(screen.queryByText(/are lost/)).not.toBeInTheDocument()
    await userEvent.selectOptions(choice('Method'), '')
    expect(screen.getByText(/neighbors on eth0 are lost/)).toBeInTheDocument()
  })

  it('adds a key after the others, and warns if it would be used at once', async () => {
    load({ protocols: { rip: { interface: { eth0: { authentication: { md5: { '2': { password: '••••••••' } } } } } } } })
    renderWithProviders(<RipPage />)
    await click('Edit RIP interface eth0')
    await click('Add key')
    const id = screen.getAllByRole('textbox', { name: 'Key ID' })[1]
    expect(id).toHaveValue('3')
    expect(screen.queryByText(/are lost/)).not.toBeInTheDocument()
    await fill(id, '1')
    expect(screen.getByText(/neighbors on eth0 are lost/)).toBeInTheDocument()
  })

  it('rejects a route map that does not exist, like VyOS', async () => {
    load({ protocols: { rip: {} } })
    renderWithProviders(<RipPage />)
    await click('Add source to Redistribution')
    await userEvent.selectOptions(choice('Source'), 'static')
    // The settings have one too.
    const routeMap = within(screen.getByRole('dialog')).getByRole('combobox', { name: 'Route map' })
    await fill(routeMap, 'NONE')
    await waitFor(() => expect(routeMap).toHaveAttribute('aria-invalid', 'true'))
    await queueDrawer()
    expect(queuedOps()).toEqual([])
  })

  it('adds an interface with a password that is never shown', async () => {
    load({ protocols: { rip: {} } })
    renderWithProviders(<RipPage />)
    await click('Add interface')
    await fill(choice('Interface'), 'eth1')
    await userEvent.selectOptions(choice('Method'), 'plaintext-password')
    await queueDrawer()
    expect(screen.getByLabelText(/^Password/)).toHaveAccessibleDescription('Enter a password.')
    expect(screen.getByLabelText(/^Password/)).toHaveAttribute('type', 'password')
    await fill(screen.getByLabelText(/^Password/), 'hunter2')
    await queueDrawer()
    expect(queuedOps()).toEqual([
      { op: 'set', path: rip('interface', 'eth1', 'authentication', 'plaintext-password'), value: 'hunter2' },
    ])
    expect(document.body).not.toHaveTextContent('hunter2')
  })

  it('filters routes, and says which missing lists VyOS accepts', async () => {
    load({ protocols: { rip: {} }, policy: { 'prefix-list': { LAN: {} } } })
    renderWithProviders(<RipPage />)
    await click('Filters')
    expect(screen.queryByText(/These lists filter nothing/)).not.toBeInTheDocument()
    await click('For all interfaces')
    expect(screen.getByText(/These lists filter nothing/)).toBeInTheDocument()
    await fill(choice('Prefix list, accepted routes'), 'NONE')
    expect(choice('Prefix list, accepted routes')).toHaveAccessibleDescription(/no IPv4 prefix list NONE.*filters nothing/)
    expect(choice('Prefix list, accepted routes')).not.toHaveAttribute('aria-invalid', 'true')
    await fill(choice('Prefix list, announced routes'), 'NONE')
    expect(choice('Prefix list, announced routes')).toHaveAttribute('aria-invalid', 'true')
    await fill(choice('Prefix list, accepted routes'), '')
    await fill(choice('Prefix list, announced routes'), 'LAN')
    await userEvent.click(screen.getByRole('checkbox', { name: 'All interfaces are passive' }))
    expect(screen.queryByRole('combobox', { name: 'Interfaces' })).not.toBeInTheDocument()
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: rip('passive-interface'), value: 'default', additive: true },
      { op: 'set', path: rip('distribute-list', 'prefix-list', 'out'), value: 'LAN' },
    ])
  })

  it('redistributes with a metric from 1 to 16', async () => {
    load({ protocols: { rip: {} } })
    renderWithProviders(<RipPage />)
    await click('Add source to Redistribution')
    await userEvent.selectOptions(choice('Source'), 'nhrp')
    await fill(text('Metric'), '0')
    expect(text('Metric')).toHaveAccessibleDescription('Enter a number from 1 to 16.')
    await fill(text('Metric'), '3')
    await queueDrawer()
    expect(queuedOps()).toEqual([
      { op: 'set', path: rip('redistribute', 'nhrp') },
      { op: 'set', path: rip('redistribute', 'nhrp', 'metric'), value: '3' },
    ])
  })
})

it('RIPng has only what VyOS knows for it', async () => {
  load({ protocols: { ripng: { interface: { eth1: {} } } } })
  neighbors('ripng', [])
  renderWithProviders(<RipngPage />)
  expect(await screen.findByText('No RIPng neighbors were heard.')).toBeInTheDocument()
  await click('Networks')
  expect(screen.getByRole('combobox', { name: 'Summaries' })).toBeInTheDocument()
  for (const name of ['Neighbors', 'Version']) expect(screen.queryByRole('combobox', { name })).not.toBeInTheDocument()
  await click('Add interface')
  expect(screen.queryByRole('combobox', { name: 'Method' })).not.toBeInTheDocument()
})

describe('Babel', () => {
  it('shows its neighbors, and redistributes without options', async () => {
    load({ protocols: { babel: { interface: { eth1: { type: 'wired' } }, redistribute: { ipv4: { static: {} } } } } })
    neighbors('babel', [
      { address: 'fe80::1', interface: 'eth1', state: 'connected', cost: 96, rtt: 4.182 },
      { address: 'fe80::2', interface: 'eth1', state: 'oneWay', cost: 65535, rtt: 0 },
    ])
    renderWithProviders(<BabelPage />)
    await screen.findByText('Connected')
    expect(await rowsOf('Live status')).toEqual([
      'fe80::1eth1Connected 964.182 ms',
      "fe80::2eth1One way it doesn't hear this routernot measured",
    ])
    const section = within(screen.getByRole('region', { name: 'IPv4 redistribution' }))
    expect(section.queryByText('Metric')).not.toBeInTheDocument()
    expect(section.queryByRole('button', { name: /^Edit/ })).not.toBeInTheDocument()
    await click('Delete Babel interface eth1')
    expect(screen.getByRole('dialog')).toHaveTextContent('The routes from Babel routers on eth1 are gone.')
    await click('Cancel')
    await click('Add source to IPv6 redistribution')
    expect(screen.queryByRole('textbox', { name: 'Metric' })).not.toBeInTheDocument()
    await userEvent.selectOptions(choice('Source'), 'ripng')
    await queueDrawer()
    expect(queuedOps()).toEqual([{ op: 'set', path: ['protocols', 'babel', 'redistribute', 'ipv6', 'ripng'] }])
  })
})

describe('RPKI', () => {
  const CACHES = {
    '192.0.2.4': { port: '323', preference: '1' },
    '192.0.2.5': { port: '323', preference: '2' },
  }
  const connected = (connected: object[]) =>
    server.use(http.get('/api/protocols/rpki/connections', () => HttpResponse.json({ connected })))

  it('shows which cache is used, and that a route map is missing', async () => {
    load({ protocols: { rpki: { cache: CACHES } } })
    connected([{ host: '192.0.2.4', port: '323' }])
    renderWithProviders(<RpkiPage />)
    await screen.findByText('Connected')
    expect(await rowsOf('Caches')).toEqual([
      '192.0.2.4Connected 3231TCP, not encrypted',
      '192.0.2.5Standby 3232TCP, not encrypted',
    ])
    expect(await screen.findByText(/the caches change nothing yet/)).toBeInTheDocument()
  })

  it('says if no cache is connected, and nothing about a route map that is there', async () => {
    load({
      protocols: { rpki: { cache: CACHES } },
      policy: { 'route-map': { IN: { rule: { '10': { match: { rpki: 'invalid' } } } } } },
    })
    connected([])
    renderWithProviders(<RpkiPage />)
    expect(await screen.findAllByText('Not connected')).toHaveLength(2)
    expect(screen.queryByText(/the caches change nothing yet/)).not.toBeInTheDocument()
  })

  it('warns before the last cache is deleted', async () => {
    load({ protocols: { rpki: { cache: CACHES } } })
    connected([])
    renderWithProviders(<RpkiPage />)
    await click('Delete RPKI cache 192.0.2.4')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await click('Delete RPKI cache 192.0.2.5')
    expect(screen.getByRole('dialog')).toHaveTextContent('BGP loses all of them.')
  })

  it('adds a cache over SSH in a VRF', async () => {
    load({
      vrf: { name: { red: { table: '100' } } },
      'vrf,name,red,protocols': { rpki: { cache: CACHES } },
      pki: { openssh: { half: { public: { key: 'AAAA' } }, cachekey: { public: { key: 'AAAA' }, private: { key: '••••••••' } } } },
    })
    renderWithProviders(<RpkiPage />, { route: '/protocols/rpki?vrf=red' })
    await click('Add cache')
    expect(text('Preference')).toHaveValue('3')
    await fill(text('Address or name'), 'rtr.example.net')
    await fill(text('Port'), '22')
    await fill(text('Preference'), '2')
    expect(text('Preference')).toHaveAccessibleDescription('192.0.2.5 has it already.')
    await fill(text('Preference'), '7')
    await userEvent.selectOptions(choice('Connection'), 'ssh')
    await fill(text('User name'), 'rpki')
    await fill(choice('Key'), 'half')
    await waitFor(() => expect(choice('Key')).toHaveAccessibleDescription('There is no OpenSSH key with both parts half.'))
    await fill(choice('Key'), 'cachekey')
    await queueDrawer()
    const path = ['vrf', 'name', 'red', 'protocols', 'rpki', 'cache', 'rtr.example.net']
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...path, 'port'], value: '22' },
      { op: 'set', path: [...path, 'preference'], value: '7' },
      { op: 'set', path: [...path, 'ssh', 'username'], value: 'rpki' },
      { op: 'set', path: [...path, 'ssh', 'key'], value: 'cachekey' },
    ])
  })

  it('refuses data that expires before the next request', async () => {
    load({ protocols: { rpki: {} } })
    renderWithProviders(<RpkiPage />)
    await fill(await screen.findByRole('textbox', { name: 'Ask for changes every (seconds)' }), '10000')
    expect(text('Forget data after (seconds)')).toHaveAccessibleDescription(/at least as long/)
    await click('Queue changes')
    expect(queuedOps()).toEqual([])
  })
})
