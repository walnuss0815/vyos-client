import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import DnsForwardingPage from './DnsForwardingPage'

const SERVICE = {
  dns: {
    forwarding: {
      'listen-address': '192.0.2.1',
      'allow-from': '192.0.2.0/24',
      'name-server': { '198.51.100.1': { port: '5353' } },
      domain: { 'corp.example.com': { 'name-server': { '192.0.2.53': {} }, addnta: {} } },
    },
  },
}
const PATH = ['service', 'dns', 'forwarding']

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const check = (name: string) => userEvent.click(screen.getByRole('checkbox', { name }))
const row = (name: RegExp) => screen.getByRole('row', { name })
const drawer = () => within(screen.getByRole('dialog'))
const queueDrawer = () => userEvent.click(drawer().getByRole('button', { name: 'Queue changes' }))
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

const nameServer = (n: number) => within(screen.getByRole('group', { name: `name server ${n}` }))

describe('DnsForwardingPage', () => {
  it('shows the settings and domains', async () => {
    renderWithProviders(<DnsForwardingPage />)
    expect(
      await screen.findByRole('row', { name: /corp\.example\.com 192\.0\.2\.53 not expected/ }),
    ).toBeInTheDocument()
    expect(nameServer(1).getByRole('textbox', { name: 'Address' })).toHaveValue('198.51.100.1')
    expect(nameServer(1).getByRole('textbox', { name: 'Port' })).toHaveValue('5353')
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<DnsForwardingPage />)
    expect(await screen.findByText(/failed to load service configuration/i)).toBeInTheDocument()
  })

  it('needs a listen address and a network to be switched on', async () => {
    load({})
    renderWithProviders(<DnsForwardingPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Switch on DNS forwarding' }))
    await click('Queue changes')
    expect(choice('Listen addresses')).toHaveAccessibleDescription('Enter an address of the router.')
    expect(choice('Allowed networks')).toHaveAccessibleDescription('Enter the network of your devices.')
    await userEvent.type(choice('Listen addresses'), '192.0.2.1,')
    await userEvent.type(choice('Allowed networks'), '192.0.2.0/24,')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'listen-address'], value: '192.0.2.1', additive: true },
      { op: 'set', path: [...PATH, 'allow-from'], value: '192.0.2.0/24', additive: true },
    ])
  })

  it('queues settings and name servers together', async () => {
    renderWithProviders(<DnsForwardingPage />)
    await screen.findByText('corp.example.com')
    await check('Also use the name servers of the router')
    await click('Remove name server 1')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'system'] },
      { op: 'delete', path: [...PATH, 'name-server', '198.51.100.1'] },
    ])
  })

  it('adds a domain, which needs a name server', async () => {
    renderWithProviders(<DnsForwardingPage />)
    await screen.findByText('corp.example.com')
    await click('Add domain')
    await fill(field('Domain'), 'example.org')
    await queueDrawer()
    expect(drawer().getByText('Add at least one name server.')).toBeInTheDocument()
    await userEvent.click(drawer().getByRole('button', { name: 'Add name server' }))
    await fill(drawer().getByRole('textbox', { name: 'Address' }), '192.0.2.54')
    await queueDrawer()
    expect(queuedOps()).toEqual([{ op: 'set', path: [...PATH, 'domain', 'example.org', 'name-server', '192.0.2.54'] }])
    expect(row(/example\.org New 192\.0\.2\.54/)).toBeInTheDocument()
  })

  it('changes and deletes a domain', async () => {
    renderWithProviders(<DnsForwardingPage />)
    await screen.findByText('corp.example.com')
    await click('Edit DNS domain corp.example.com')
    await check('Domain has no DNSSEC')
    await queueDrawer()
    await click('Delete DNS domain corp.example.com')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: [...PATH, 'domain', 'corp.example.com', 'addnta'] },
      { op: 'delete', path: [...PATH, 'domain', 'corp.example.com'] },
    ])
  })

  it('changes the rare options, and shows only groups with values', async () => {
    load({ dns: { forwarding: { ...SERVICE.dns.forwarding, options: { 'ecs-ipv4-bits': '20' } } } })
    renderWithProviders(<DnsForwardingPage />)
    await screen.findByText('corp.example.com')
    expect(field('Bits of IPv4 addresses')).toHaveValue('20')
    expect(screen.queryByRole('textbox', { name: 'Prefix' })).not.toBeInTheDocument()

    await click('Devices with only IPv6 (DNS64)')
    await fill(field('Prefix'), '64:ff9b::/64')
    expect(field('Prefix')).toHaveAccessibleDescription('Enter a prefix with the length /96.')
    await fill(field('Prefix'), '64:ff9b::/96')
    await fill(field('Bits of IPv4 addresses'), '')
    await click('Contact with other servers')
    await userEvent.type(choice('Never ask'), '!192.168.1.53,')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'recursion-exclude-address'], value: '!192.168.1.53', additive: true },
      { op: 'set', path: [...PATH, 'dns64-prefix'], value: '64:ff9b::/96' },
      { op: 'delete', path: [...PATH, 'options', 'ecs-ipv4-bits'] },
    ])
  })

  it('says whether NAT64 translates the addresses of DNS64', async () => {
    const forwarding = { ...SERVICE.dns.forwarding, 'dns64-prefix': '64:ff9b::/96' }
    let nat64 = {}
    let nat64Requests = 0
    server.use(
      http.get('/api/config/tree', ({ request }) => {
        const path = new URL(request.url).searchParams.get('path')
        if (path === 'nat64') nat64Requests++
        return HttpResponse.json({ data: path === 'service' ? { dns: { forwarding } } : path === 'nat64' ? nat64 : {} })
      }),
    )
    const { unmount } = renderWithProviders(<DnsForwardingPage />)
    expect(await screen.findByText(/^No active NAT64 rule has this prefix/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'NAT > NAT64' })).toHaveAttribute('href', '/nat/nat64')
    unmount()

    nat64 = { source: { rule: { '10': { source: { prefix: '64:ff9b:0::/96' } } } } }
    renderWithProviders(<DnsForwardingPage />)
    // The note only shows while no rule has the prefix.
    await screen.findByRole('textbox', { name: 'Prefix' })
    await waitFor(() => expect(nat64Requests).toBe(2))
    await waitFor(() => expect(screen.queryByText(/^No active NAT64 rule has this prefix/)).not.toBeInTheDocument())
  })

  it('loads a zone from one source', async () => {
    renderWithProviders(<DnsForwardingPage />)
    await screen.findByText('corp.example.com')
    await click('Zones to load completely')
    await click('Add zone')
    const zone = within(screen.getByRole('group', { name: 'zone 1' }))
    await fill(zone.getByRole('textbox', { name: 'Domain' }), 'example.org')
    await click('Queue changes')
    expect(zone.getByText('Enter this or a DNS server.')).toBeInTheDocument()
    await fill(zone.getByRole('textbox', { name: 'From a web address' }), 'https://example.org/zone')
    await fill(zone.getByRole('textbox', { name: 'Or from a DNS server' }), '192.0.2.53')
    expect(zone.getByText('Only one of both is possible.')).toBeInTheDocument()
    await fill(zone.getByRole('textbox', { name: 'From a web address' }), '')
    await userEvent.click(zone.getByRole('checkbox', { name: /^Load only when/ }))
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'zone-cache', 'example.org', 'source', 'axfr'], value: '192.0.2.53' },
      { op: 'set', path: [...PATH, 'zone-cache', 'example.org', 'options', 'refresh', 'on-reload'] },
    ])
  })

  it('keeps the hidden login of a zone when something else changes', async () => {
    const url = 'https://••••••••@example.org/zone'
    const required = { 'listen-address': '192.0.2.1', 'allow-from': '192.0.2.0/24' }
    load({ dns: { forwarding: { ...required, 'zone-cache': { 'example.org': { source: { url } } } } } })
    renderWithProviders(<DnsForwardingPage />)
    expect(await screen.findByRole('textbox', { name: 'From a web address' })).toHaveValue(url)
    await fill(field('Largest size in MB'), '5')
    await click('Queue changes')
    const size = { op: 'set', path: [...PATH, 'zone-cache', 'example.org', 'options', 'max-zone-size'], value: '5' }
    expect(queuedOps()).toEqual([size])

    await fill(field('From a web address'), `${url}/b`)
    await click('Queue changes')
    expect(field('From a web address')).toHaveAccessibleDescription(/^Enter the user name and password again/)
    expect(queuedOps()).toEqual([size])
  })

  it('shows how full the cache is', async () => {
    server.use(
      http.get('/api/service/dns/forwarding/status', () =>
        HttpResponse.json({ entries: 1234, maxEntries: 10000, size: '8.14 kbytes' }),
      ),
    )
    renderWithProviders(<DnsForwardingPage />)
    expect(await screen.findByText('1,234 of at most 10,000 entries, 8.14 kbytes')).toBeInTheDocument()
  })
})
