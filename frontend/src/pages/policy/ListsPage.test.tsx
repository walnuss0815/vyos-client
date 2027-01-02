import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import ListsPage from './ListsPage'

const POLICY = {
  'as-path-list': { TRANSIT: { rule: { '10': { action: 'permit', regex: '^64512' } } } },
  'access-list': {
    '10': {
      description: 'loopbacks',
      rule: {
        '10': { action: 'permit', source: { network: '192.0.2.0', 'inverse-mask': '0.0.0.255' } },
        '20': { action: 'deny', source: { any: {} } },
      },
    },
    '100': {
      rule: { '10': { action: 'permit', source: { any: {} }, destination: { host: '255.255.255.0' } } },
    },
  },
  'access-list6': {
    LAN: { rule: { '10': { action: 'permit', source: { network: '2001:db8::/32', 'exact-match': {} } } } },
  },
  'community-list': { BLACKHOLE: { rule: { '10': { action: 'deny', regex: 'blackhole' } } } },
}

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
// An empty list has its add button twice.
const click = (name: string) => userEvent.click(screen.getAllByRole('button', { name })[0])
const section = (name: string) => within(screen.getByRole('region', { name }))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: POLICY })))
})

async function open(button?: string) {
  renderWithProviders(<ListsPage />)
  await screen.findByRole('region', { name: 'AS path lists' })
  if (button) await click(button)
}

describe('ListsPage', () => {
  it('scrolls to the list that the address names', async () => {
    const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView')
    renderWithProviders(<ListsPage />, { route: '/policy/lists#access-list-100' })
    await screen.findByRole('group', { name: 'IPv4 access list 100' })
    expect(scrolled.mock.contexts).toEqual([screen.getByRole('group', { name: 'IPv4 access list 100' })])
    scrolled.mockRestore()
  })

  it('shows the lists of all kinds', async () => {
    await open()
    expect(section('AS path lists').getByText('^64512')).toBeInTheDocument()
    expect(section('Community lists').getByText('blackhole')).toBeInTheDocument()
    expect(section('Extended community lists').getByText('No extended community lists yet.')).toBeInTheDocument()
    expect(section('Large community lists').getByText('No large community lists yet.')).toBeInTheDocument()
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<ListsPage />)
    expect(await screen.findByText(/failed to load policy configuration/i)).toBeInTheDocument()
  })

  it('adds a rule', async () => {
    await open('Add rule to TRANSIT')
    await click('Queue changes')
    expect(field('Expression')).toHaveAccessibleDescription('Enter an expression.')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Action' }), 'deny')
    await fill(field('Expression'), '_64513$')
    await click('Queue changes')
    const path = ['policy', 'as-path-list', 'TRANSIT', 'rule', '20']
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...path, 'action'], value: 'deny' },
      { op: 'set', path: [...path, 'regex'], value: '_64513$' },
    ])
  })

  it('changes a rule', async () => {
    await open('Edit community list BLACKHOLE rule 10')
    await fill(field('Expression'), '64512:666')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: ['policy', 'community-list', 'BLACKHOLE', 'rule', '10', 'regex'], value: '64512:666' },
    ])
  })

  it('checks large communities', async () => {
    await open('Add large community list')
    await fill(field('Name'), 'a.b')
    expect(field('Name')).toHaveAccessibleDescription('Use only letters, digits, - and _.')
    await fill(field('Name'), 'LARGE')
    await click('Queue changes')
    await click('Add rule to LARGE')
    await fill(field('Expression'), '64512:1')
    expect(field('Expression')).toHaveAccessibleDescription(/three parts/)
  })

  it('shows access lists as networks with lengths', async () => {
    await open()
    const cells = (name: string) =>
      within(screen.getByRole('group', { name }))
        .getAllByRole('row')
        .slice(1)
        .map((row) =>
          within(row)
            .getAllByRole('cell')
            .slice(0, 4)
            .map((cell) => cell.textContent),
        )
    expect(cells('IPv4 access list 10')).toEqual([
      ['10', 'permit', '192.0.2.0/24', 'any'],
      ['20', 'deny', 'any', 'any'],
    ])
    expect(cells('IPv4 access list 100')).toEqual([['10', 'permit', 'any', '/24']])
    expect(cells('IPv6 access list LAN')).toEqual([['10', 'permit', '2001:db8::/32', 'exact']])
    expect(screen.getByRole('group', { name: 'IPv4 access list 10' })).toHaveTextContent(/Standard.*loopbacks/)
    expect(screen.getByRole('group', { name: 'IPv4 access list 100' })).toHaveTextContent(/Extended/)
  })

  it('adds an access list and a rule with a network', async () => {
    await open('Add IPv4 access list')
    await fill(field('Number'), 'LAN')
    expect(field('Number')).toHaveAccessibleDescription(/enter a number/i)
    await fill(field('Number'), '20')
    expect(screen.getByText('Standard list: only compares the network of a route.')).toBeInTheDocument()
    await click('Queue changes')
    await click('Add rule to 20')
    await click('Queue changes')
    expect(screen.getByRole('combobox', { name: 'Matches' })).toHaveAccessibleDescription('Choose what matches.')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Action' }), 'permit')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Matches' }), 'network')
    await fill(field('Network'), '192.0.2.7')
    await fill(field('Inverse mask'), '0.0.0.255')
    expect(screen.getByText(/enter 192\.0\.2\.0 as the network/)).toBeInTheDocument()
    await fill(field('Network'), '192.0.2.0')
    expect(
      screen.getByText('This is 192.0.2.0/24. Matches all routes whose address is in it, whatever their length.'),
    ).toBeInTheDocument()
    await click('Queue changes')
    const path = ['policy', 'access-list', '20']
    expect(queuedOps()).toEqual([
      { op: 'set', path },
      { op: 'set', path: [...path, 'rule', '10', 'action'], value: 'permit' },
      { op: 'set', path: [...path, 'rule', '10', 'source', 'network'], value: '192.0.2.0' },
      { op: 'set', path: [...path, 'rule', '10', 'source', 'inverse-mask'], value: '0.0.0.255' },
    ])
  })

  it('explains the destination of an extended list as a netmask', async () => {
    await open('Edit IPv4 access list 100 rule 10')
    expect(screen.getByText('Matches routes with the length /24.')).toBeInTheDocument()
    await fill(field('Netmask'), '192.0.2.1')
    expect(screen.getByText(/this is no netmask/)).toBeInTheDocument()
    await fill(field('Netmask'), '255.255.0.0')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: ['policy', 'access-list', '100', 'rule', '10', 'destination', 'host'], value: '255.255.0.0' },
    ])
  })

  it('needs an inverse mask in an extended list, like VyOS', async () => {
    await open('Edit IPv4 access list 100 rule 10')
    const [source, netmask] = ['Network of the route (source)', 'Netmask of the route (destination)'].map((name) =>
      within(screen.getByRole('group', { name })),
    )
    for (const [end, name, value] of [[source, 'Network', '10.0.0.0'], [netmask, 'Netmask', '255.255.0.0']] as const) {
      await userEvent.selectOptions(end.getByRole('combobox', { name: 'Matches' }), 'network')
      await fill(end.getByRole('textbox', { name }), value)
    }
    await click('Queue changes')
    expect(queuedOps()).toEqual([])
    for (const end of [source, netmask]) {
      const mask = end.getByRole('textbox', { name: 'Inverse mask' })
      expect(mask).toHaveAccessibleDescription(/^Enter an inverse mask/)
      await fill(mask, '0.0.255.0')
    }
    await fill(source.getByRole('textbox', { name: 'Inverse mask' }), '0.255.255.255')
    expect(source.getByText(/address is in it, if their length matches below/)).toBeInTheDocument()
    await click('Queue changes')
    expect(queuedOps()).toHaveLength(6)
  })

  it('changes an IPv6 access list', async () => {
    await open('Edit IPv6 access list LAN rule 10')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Matches' }), 'any')
    await click('Queue changes')
    const path = ['policy', 'access-list6', 'LAN', 'rule', '10', 'source']
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...path, 'any'] },
      { op: 'delete', path: [...path, 'network'] },
      { op: 'delete', path: [...path, 'exact-match'] },
    ])
  })
})
