import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { createTestQueryClient, fill, renderWithProviders } from '../../test/testUtils'
import Nat64Page from './Nat64Page'

const RULE = {
  description: 'Phones',
  source: { prefix: '64:ff9b::/96' },
  translation: { pool: { '1': { address: '192.0.2.10', port: '61001-65535', protocol: { tcp: {} } } } },
}
const PATH = ['nat64', 'source', 'rule', '10']

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))

function load(rules: object, dns64?: string) {
  const trees: Record<string, unknown> = {
    nat64: { source: { rule: rules } },
    service: { dns: { forwarding: dns64 === undefined ? undefined : { 'listen-address': '192.0.2.1', 'dns64-prefix': dns64 } } },
  }
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({ data: trees[new URL(request.url).searchParams.get('path') ?? ''] ?? {} }),
    ),
  )
}

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
})

it('shows the rule and that the firewall does not filter its traffic', async () => {
  load({ '10': RULE }, '64:ff9b::/96')
  renderWithProviders(<Nat64Page />)
  expect(
    await screen.findByRole('row', { name: /10 Phones 64:ff9b::\/96 192\.0\.2\.10 :61001-65535 for tcp any/ }),
  ).toBeInTheDocument()
  expect(screen.getByText(/The firewall doesn't filter what NAT64 translates/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'IPv6 raw ruleset prerouting' })).toHaveAttribute(
    'href',
    '/firewall/rulesets/ipv6/raw/prerouting',
  )
  expect(screen.queryByRole('button', { name: 'Add rule' })).not.toBeInTheDocument()
  expect(screen.queryByText(/DNS64/)).not.toBeInTheDocument()
})

it('says that DNS64 is off or has another prefix', async () => {
  load({ '10': RULE })
  const { unmount } = renderWithProviders(<Nat64Page />)
  expect(await screen.findByText(/^DNS64 is off/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'DNS forwarding' })).toHaveAttribute('href', '/service/dns-forwarding/settings')
  unmount()

  load({ '10': RULE }, '2001:db8:64::/96')
  renderWithProviders(<Nat64Page />)
  expect(await screen.findByText(/^The prefixes don't match/)).toBeInTheDocument()
})

it('adds a rule with a pool', async () => {
  load({})
  renderWithProviders(<Nat64Page />)
  await screen.findByText(/^No NAT64 rule yet/)
  await userEvent.click(screen.getAllByRole('button', { name: 'Add rule' })[0])
  expect(screen.getByRole('combobox', { name: 'Prefix' })).toHaveValue('64:ff9b::/96')
  await click('Add pool')
  const pool = within(screen.getByRole('group', { name: 'pool 1' }))
  await click('Queue changes')
  expect(pool.getByText('Enter an address.')).toBeInTheDocument()
  await fill(pool.getByRole('textbox', { name: 'Address' }), '192.0.2.10')
  await fill(pool.getByRole('textbox', { name: 'Ports' }), '1-65535')
  expect(screen.getByText(/The router uses the ports from 32768 to 60999/)).toBeInTheDocument()
  await fill(pool.getByRole('textbox', { name: 'Ports' }), '61001-65535')
  await userEvent.click(pool.getByRole('checkbox', { name: 'icmp' }))
  await click('Queue changes')

  const path = [...PATH, 'translation', 'pool', '1']
  expect(queuedOps()).toEqual([
    { op: 'set', path: [...PATH, 'source', 'prefix'], value: '64:ff9b::/96' },
    { op: 'set', path: [...path, 'address'], value: '192.0.2.10' },
    { op: 'set', path: [...path, 'port'], value: '61001-65535' },
    { op: 'set', path: [...path, 'protocol', 'icmp'] },
  ])
})

it('disables the rule, and offers to add one once it is deleted', async () => {
  load({ '10': RULE }, '64:ff9b::/96')
  renderWithProviders(<Nat64Page />)
  await screen.findByText('Phones')
  await click('Disable NAT64 rule 10')
  expect(queuedOps()).toEqual([{ op: 'set', path: [...PATH, 'disable'] }])
  expect(screen.queryByText(/The firewall doesn't filter/)).not.toBeInTheDocument()
  await click('Delete NAT64 rule 10')
  expect(screen.getByRole('button', { name: 'Add rule' })).toBeInTheDocument()
})

it('says that only one rule can run', async () => {
  load({ '10': RULE, '20': { ...RULE, disable: {} } })
  renderWithProviders(<Nat64Page />)
  expect(await screen.findByText(/can only run one NAT64 rule/)).toBeInTheDocument()
})

it('renumbers the rule after a confirmation, because its connections end', async () => {
  load({ '5': RULE }, '64:ff9b::/96')
  renderWithProviders(<Nat64Page />)
  await screen.findByText('Phones')
  await click('Renumber rules')
  expect(screen.getByText(/All connections through NAT64 end/)).toBeInTheDocument()
  await click('Queue changes')
  expect(queuedOps()).toEqual([])
  await userEvent.click(screen.getByRole('checkbox', { name: 'Renumber the rules anyway' }))
  await click('Queue changes')
  expect(queuedOps()).toEqual([
    { op: 'delete', path: ['nat64', 'source', 'rule', '5'] },
    { op: 'set', path: [...PATH, 'description'], value: 'Phones' },
    { op: 'set', path: [...PATH, 'source', 'prefix'], value: '64:ff9b::/96' },
    { op: 'set', path: [...PATH, 'translation', 'pool', '1', 'address'], value: '192.0.2.10' },
    { op: 'set', path: [...PATH, 'translation', 'pool', '1', 'port'], value: '61001-65535' },
    { op: 'set', path: [...PATH, 'translation', 'pool', '1', 'protocol', 'tcp'] },
  ])
  expect(screen.queryByText(/can only run one NAT64 rule/)).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Add rule' })).not.toBeInTheDocument()
  for (const kind of ['Edit', 'Disable', 'Delete']) {
    expect(screen.getByRole('button', { name: `${kind} NAT64 rule 10` })).toHaveAttribute('aria-disabled', 'true')
  }
})

describe('enabling a rule', () => {
  const taking = { ...RULE, disable: {}, translation: { pool: { '1': { address: '192.0.2.10', port: '443' } } } }
  const own = () =>
    http.get('/api/interfaces', () =>
      HttpResponse.json({ interfaces: [{ name: 'eth0', addresses: [{ address: '192.0.2.10', prefixLength: 24, scope: 'global' }] }] }),
    )

  it('asks if its pool takes the ports of this app', async () => {
    load({ '10': taking })
    server.use(own())
    renderWithProviders(<Nat64Page />)
    await screen.findByText('Phones')
    await click('Enable NAT64 rule 10')
    expect(screen.getByRole('dialog', { name: 'Enable NAT64 rule 10?' })).toHaveTextContent(/belongs to the router/)
    expect(queuedOps()).toEqual([])
    await userEvent.click(screen.getByRole('button', { name: 'Enable' }))
    expect(queuedOps()).toEqual([{ op: 'delete', path: [...PATH, 'disable'] }])
  })

  it('asks nothing if its pool uses free ports', async () => {
    load({ '10': { ...RULE, disable: {} } })
    server.use(own())
    renderWithProviders(<Nat64Page />)
    await screen.findByText('Phones')
    await click('Enable NAT64 rule 10')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(queuedOps()).toEqual([{ op: 'delete', path: [...PATH, 'disable'] }])
  })

  const failing = () => http.get('/api/interfaces', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 }))

  it('asks with a general text if the addresses of the router fail to load', async () => {
    load({ '10': taking })
    server.use(failing())
    renderWithProviders(<Nat64Page />)
    await screen.findByText('Phones')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Enable NAT64 rule 10' })).not.toHaveAttribute('aria-disabled'))
    await click('Enable NAT64 rule 10')
    expect(screen.getByRole('dialog', { name: 'Enable NAT64 rule 10?' })).toHaveTextContent(
      /The app can't tell which addresses the router has\. A pool with these ports can take ports of the router/,
    )
  })

  it('asks nothing about a pool of free ports if the addresses fail to load', async () => {
    load({ '10': { ...RULE, disable: {} } })
    server.use(failing())
    renderWithProviders(<Nat64Page />)
    await screen.findByText('Phones')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Enable NAT64 rule 10' })).not.toHaveAttribute('aria-disabled'))
    await click('Enable NAT64 rule 10')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('keeps the question open while the addresses fail to load again', async () => {
    load({ '10': taking })
    let release = () => {}
    let blocking = false
    const gate = new Promise<void>((resolve) => (release = resolve))
    let requests = 0
    server.use(
      http.get('/api/interfaces', async () => {
        requests++
        if (blocking) await gate
        return HttpResponse.json({ error: 'unreachable' }, { status: 502 })
      }),
    )
    const queryClient = createTestQueryClient()
    renderWithProviders(<Nat64Page />, { queryClient })
    await screen.findByText('Phones')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Enable NAT64 rule 10' })).not.toHaveAttribute('aria-disabled'))
    await click('Enable NAT64 rule 10')
    // The second try runs: without data, the query is pending again until it fails.
    const before = requests
    blocking = true
    const second = queryClient.refetchQueries({ queryKey: ['interfaces'] })
    await waitFor(() => expect(requests).toBeGreaterThan(before))
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(screen.getByRole('dialog', { name: 'Enable NAT64 rule 10?' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Enable NAT64 rule 10' })).not.toHaveAttribute('aria-disabled')
    release()
    await second
    expect(screen.getByRole('dialog', { name: 'Enable NAT64 rule 10?' })).toBeInTheDocument()
  })

  it('waits for the addresses of the router', async () => {
    load({ '10': taking })
    server.use(http.get('/api/interfaces', () => delay('infinite')))
    renderWithProviders(<Nat64Page />)
    await screen.findByText('Phones')
    expect(screen.getByRole('button', { name: 'Enable NAT64 rule 10' })).toHaveAttribute('aria-disabled', 'true')
  })
})
