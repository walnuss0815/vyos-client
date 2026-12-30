import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders, routerHas } from '../../test/testUtils'
import WanPage from './WanPage'

const WAN = {
  'sticky-connections': { inbound: {} },
  'interface-health': {
    eth0: { nexthop: 'dhcp', test: { '0': { type: 'ttl', target: '192.0.2.1', 'ttl-limit': '3' } } },
    eth1: { nexthop: '198.51.100.1' },
  },
  rule: {
    '10': { description: 'Office', failover: {}, protocol: 'tcp', destination: { port: '443' }, interface: { eth0: {} } },
    '20': { exclude: {}, 'inbound-interface': 'eth2' },
  },
}
const path = (...rest: string[]) => ['load-balancing', 'wan', ...rest]

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string, scope: Pick<typeof screen, 'getByRole'> = screen) => scope.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const queue = () => userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Queue changes' }))
const cells = (name: string) =>
  within(screen.getByRole('region', { name }))
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    )
const load = (wan?: unknown) =>
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      const isWan = new URL(request.url).searchParams.get('path') === 'load-balancing'
      return HttpResponse.json({ data: isWan && wan ? { wan } : {} })
    }),
  )

let statusRequests = 0
beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  statusRequests = 0
  load(WAN)
  server.use(
    http.get('/api/load-balancing/wan/status', () => {
      statusRequests++
      return HttpResponse.json({
        interfaces: [{ interface: 'eth0', active: false, lastStatusChange: '2026-12-01 10:00:00', failures: 4 }],
      })
    }),
  )
})

async function open(button?: string) {
  renderWithProviders(<WanPage />)
  await screen.findByRole('region', { name: 'Rules' })
  if (button) await click(button)
}

describe('WanPage', () => {
  it('lists interfaces with their checks and users, and rules', async () => {
    await open()
    expect(cells('Interfaces').map((row) => row.slice(0, -1))).toEqual([
      ['eth0', 'dhcp', '0: ttl 192.0.2.1, 3 hops, 5 s', '1 / 1 checks', 'rule 10'],
      ['eth1', '198.51.100.1', 'ping the next hop', '1 / 1 checks', 'nothing'],
    ])
    expect(cells('Rules').map((row) => row.slice(0, -1))).toEqual([
      ['10', 'OfficeFailover', 'all', 'tcp to :443', 'eth0'],
      ['20', '', 'eth2', 'all', 'not balanced'],
    ])
  })

  it('shows the live status', async () => {
    await open()
    await waitFor(() => expect(cells('Live status')).toEqual([['eth0', 'Failed', '2026-12-01 10:00:00', '4']]))
  })

  it('asks for no status while it is off on the router', async () => {
    load()
    await open()
    expect(screen.getByText('There are no WAN interfaces on the router.')).toBeInTheDocument()
    expect(statusRequests).toBe(0)
  })

  it('adds an interface with a check in one go', async () => {
    await open('Add WAN interface')
    await queue()
    expect(choice('Interface')).toHaveAccessibleDescription('Enter an interface.')
    expect(choice('Next hop')).toHaveAccessibleDescription('Enter an address or dhcp.')
    await fill(choice('Interface'), 'eth2')
    await fill(choice('Next hop'), '203.0.113.1')
    await click('Add check')
    expect(field('Number')).toHaveValue('0')
    await userEvent.selectOptions(choice('Type'), 'user-defined')
    await queue()
    expect(field('Script', within(screen.getByRole('dialog')))).toHaveAccessibleDescription('Enter the path of a script.')
    await fill(field('Script', within(screen.getByRole('dialog'))), '/config/scripts/check.sh')
    await queue()
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('interface-health', 'eth2', 'nexthop'), value: '203.0.113.1' },
      { op: 'set', path: path('interface-health', 'eth2', 'test', '0', 'type'), value: 'user-defined' },
      { op: 'set', path: path('interface-health', 'eth2', 'test', '0', 'test-script'), value: '/config/scripts/check.sh' },
    ])
  })

  it('edits a check', async () => {
    await open('Edit WAN interface eth0')
    await fill(field('Hops'), '5')
    await queue()
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('interface-health', 'eth0', 'test', '0', 'ttl-limit'), value: '5' },
    ])
  })

  it('gives checks and rules added before a commit their own numbers', async () => {
    await open('Edit WAN interface eth0')
    await click('Add check')
    await fill(screen.getAllByRole('textbox', { name: 'Target' })[1], '192.0.2.2')
    await queue()
    await click('Edit WAN interface eth0')
    await click('Add check')
    expect(screen.getAllByRole('textbox', { name: 'Number' }).map((input) => (input as HTMLInputElement).value)).toEqual([
      '0',
      '1',
      '2',
    ])
    await click('Cancel')
    await click('Discard')

    for (const number of ['30', '40']) {
      await click('Add WAN rule')
      expect(field('Rule number')).toHaveValue(number)
      await userEvent.click(screen.getByRole('checkbox', { name: 'Exclude from load balancing' }))
      await queue()
    }
    expect(queuedOps().slice(-2)).toEqual([
      { op: 'set', path: path('rule', '30', 'exclude') },
      { op: 'set', path: path('rule', '40', 'exclude') },
    ])
  }, 15_000)

  it('asks for what a rule needs', async () => {
    await open('Add WAN rule')
    await queue()
    expect(screen.getByText('Add an interface, or exclude the traffic below.')).toBeInTheDocument()
    await click('Add interface')
    await fill(within(screen.getByRole('dialog')).getByRole('combobox', { name: 'Interface' }), 'eth9')
    expect(screen.getByText('There is no WAN interface eth9.')).toBeInTheDocument()
    await click('Destination')
    await fill(field('Port'), '80')
    expect(choice('Protocol')).toHaveAccessibleDescription('Ports need tcp, udp or tcp_udp.')
    expect(queuedOps()).toEqual([])
  })

  it('names the rules that use an interface before it is deleted', async () => {
    await open('Delete WAN interface eth0')
    expect(screen.getByText(/Still used by rule 10/)).toBeInTheDocument()
    await click('Delete')
    expect(cells('Interfaces')[0][0]).toBe('eth0Still in useTo be deleted')
  })

  it('says that it needs an interface, and offers to remove the rest', async () => {
    load({ 'interface-health': { eth0: { nexthop: 'dhcp' } }, 'flush-connections': {} })
    await open('Delete WAN interface eth0')
    expect(screen.getByText('WAN load balancing needs at least one interface.')).toBeInTheDocument()
    await click('Remove WAN load balancing')
    expect(queuedOps().at(-1)).toEqual({ op: 'delete', path: path() })
    expect(screen.queryByText('VyOS will reject the next commit')).not.toBeInTheDocument()
  })

  it('warns before it switches source NAT off, and queues the settings together', async () => {
    await open()
    await userEvent.click(screen.getByRole('checkbox', { name: 'No source NAT' }))
    expect(screen.getByRole('checkbox', { name: 'No source NAT' })).toBeChecked()
    expect(screen.getByText(/replies don't find the way back/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Sticky incoming connections' }))
    expect(queuedOps()).toEqual([])
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('disable-source-nat') },
      { op: 'delete', path: path('sticky-connections') },
    ])
  })
})

it('leaves out the settings that the router lacks', async () => {
  routerHas(['disable-source-nat', 'flush-connections', 'interface-health * nexthop'].map((option) => `load-balancing wan ${option}`))
  await open()
  expect(screen.getByLabelText('No source NAT')).toBeInTheDocument()
  expect(screen.queryByLabelText('Specific routes first')).not.toBeInTheDocument()
})
