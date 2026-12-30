import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders, routerHas } from '../../test/testUtils'
import RouteMapsPage from './RouteMapsPage'

const POLICY = {
  'prefix-list': { OWN: {} },
  'route-map': {
    EXPORT: {
      description: 'to the provider',
      rule: {
        '10': {
          action: 'permit',
          description: 'own networks',
          match: { ip: { address: { 'prefix-list': 'OWN' } }, protocol: 'static', peer: '192.0.2.1' },
          set: { community: { add: ['64512:1', '64512:2'] }, 'atomic-aggregate': {}, future: '1' },
          'on-match': { next: {} },
        },
        '20': { action: 'deny' },
      },
    },
  },
}
const PATH = ['policy', 'route-map', 'EXPORT', 'rule']

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const cells = (name: string) =>
  within(screen.getByRole('group', { name }))
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        .slice(0, -1)
        .map((cell) => cell.textContent),
    )

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: POLICY })))
})

async function open(button?: string) {
  renderWithProviders(<RouteMapsPage />)
  await screen.findByRole('group', { name: 'route map EXPORT' })
  if (button) await click(button)
}

describe('RouteMapsPage', () => {
  it('describes the rules, also options that the form does not know', async () => {
    await open()
    expect(screen.getByText('to the provider')).toBeInTheDocument()
    expect(cells('route map EXPORT')).toEqual([
      [
        '10',
        'permit',
        'prefix list OWN, from static, neighbor 192.0.2.1',
        'add community 64512:1 64512:2, mark as summarized, other changes: future',
        'go on with rule 20',
        'own networks',
      ],
      ['20', 'deny', 'all routes', 'none', 'route is dropped', ''],
    ])
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<RouteMapsPage />)
    expect(await screen.findByText(/failed to load policy configuration/i)).toBeInTheDocument()
  })

  it('adds a route map without a description', async () => {
    await open('Add route map')
    await fill(field('Name'), 'IMPORT')
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'set', path: ['policy', 'route-map', 'IMPORT'] }])
  })

  it('adds a rule and suggests the existing lists', async () => {
    await open('Add rule to EXPORT')
    await click('Queue changes')
    expect(choice('Action')).toHaveAccessibleDescription('Choose an action.')
    await userEvent.selectOptions(choice('Action'), 'permit')
    await userEvent.click(choice('IPv4 prefix list'))
    await userEvent.click(await screen.findByRole('option', { name: 'OWN' }))
    await fill(field('Set weight'), '100')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, '30', 'action'], value: 'permit' },
      { op: 'set', path: [...PATH, '30', 'match', 'ip', 'address', 'prefix-list'], value: 'OWN' },
      { op: 'set', path: [...PATH, '30', 'set', 'weight'], value: '100' },
    ])
  })

  it('shows all communities and removes the replaced one', async () => {
    await open('Edit route map EXPORT rule 10')
    await click('Remove 64512:2')
    await userEvent.type(choice('Add communities'), 'no-export')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, '10', 'set', 'community', 'add'], value: 'no-export', additive: true },
      { op: 'delete', path: [...PATH, '10', 'set', 'community', 'add'], value: '64512:2' },
    ])
  })

  it('rejects combinations that VyOS rejects', async () => {
    await open('Edit route map EXPORT rule 10')
    await userEvent.selectOptions(choice('Action'), 'deny')
    expect(choice('Action')).toHaveAccessibleDescription("Can't continue with another rule after deny.")
    await fill(field('Continue with rule'), '10')
    expect(field('Continue with rule')).toHaveAccessibleDescription('Enter the number of a later rule.')
    await userEvent.type(choice('Replace all communities with'), '64512:3{Enter}')
    expect(choice('Replace all communities with')).toHaveAccessibleDescription(
      "Can't be combined with adding communities.",
    )
    await userEvent.click(screen.getByRole('checkbox', { name: 'Remove all communities' }))
    expect(choice('Add communities')).toHaveAccessibleDescription("Can't be combined with removing all communities.")
  })

  it('deletes a rule', async () => {
    await open('Delete route map EXPORT rule 20')
    expect(queuedOps()).toEqual([{ op: 'delete', path: [...PATH, '20'] }])
  })

  it('offers the rare options in groups that start folded', async () => {
    await open('Add rule to EXPORT')
    await userEvent.selectOptions(choice('Action'), 'permit')
    expect(screen.queryByRole('textbox', { name: 'IPv4 next hop' })).not.toBeInTheDocument()
    await click('Match by next hop')
    await fill(field('IPv4 next hop'), '192.0.2.300')
    expect(field('IPv4 next hop')).toHaveAccessibleDescription(/enter an address/i)
    await fill(field('IPv4 next hop'), '192.0.2.1')
    await click('Change the next hop')
    await fill(choice('Set IPv4 next hop'), 'unchanged')
    await click('Change large communities')
    await userEvent.type(choice('Add large communities'), '64512:1:1{Enter}')
    await click('Change extended communities')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Keep the bandwidth within the own AS' }))
    expect(choice('Set bandwidth (Mbit/s)')).toHaveAccessibleDescription('Enter a bandwidth.')
    await fill(choice('Set bandwidth (Mbit/s)'), '100')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, '30', 'action'], value: 'permit' },
      { op: 'set', path: [...PATH, '30', 'match', 'ip', 'nexthop', 'address'], value: '192.0.2.1' },
      { op: 'set', path: [...PATH, '30', 'set', 'ip-next-hop'], value: 'unchanged' },
      { op: 'set', path: [...PATH, '30', 'set', 'large-community', 'add'], value: '64512:1:1', additive: true },
      { op: 'set', path: [...PATH, '30', 'set', 'extcommunity', 'bandwidth'], value: '100' },
      { op: 'set', path: [...PATH, '30', 'set', 'extcommunity', 'bandwidth-non-transitive'] },
    ])
  })

  it('rejects lists that VyOS looks for, and warns about the others', async () => {
    await open('Add rule to EXPORT')
    await userEvent.selectOptions(choice('Action'), 'permit')
    await fill(choice('Community list'), 'NOPE')
    expect(choice('Community list')).toHaveAccessibleDescription('There is no community list NOPE.')
    await fill(choice('Community list'), '')
    await fill(choice('AS path list'), 'NOPE')
    expect(screen.getByText('There is no AS path list NOPE, so the rule never matches.')).toBeInTheDocument()
    await click('Queue changes')
    expect(queuedOps()).toHaveLength(2)
  })

  it('shows the older way to continue with a rule in the same field', async () => {
    const rules = { '10': { action: 'permit', continue: '30' }, '30': { action: 'deny' } }
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: { 'route-map': { EXPORT: { rule: rules } } } })))
    await open('Edit route map EXPORT rule 10')
    expect(field('Continue with rule')).toHaveValue('30')
    await fill(field('Continue with rule'), '20')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, '10', 'on-match', 'goto'], value: '20' },
      { op: 'delete', path: [...PATH, '10', 'continue'] },
    ])
  })

  it('does not move rules if one goes on with a certain number', async () => {
    const rules = { '10': { action: 'permit', 'on-match': { goto: '30' } }, '30': { action: 'deny' } }
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: { 'route-map': { EXPORT: { rule: rules } } } })))
    await open('Move down route map EXPORT rule 10')
    expect(screen.getByText(/rule 10 goes on with rule 30/i)).toBeInTheDocument()
    expect(queuedOps()).toEqual([])

    // The reason goes together with its cause.
    await click('Edit route map EXPORT rule 10')
    await fill(field('Continue with rule'), '')
    await click('Queue changes')
    expect(screen.queryByText(/goes on with rule 30/i)).not.toBeInTheDocument()
  })

  it('moves a rule to another number', async () => {
    await open('Move up route map EXPORT rule 20')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: [...PATH, '20'] },
      { op: 'set', path: [...PATH, '5', 'action'], value: 'deny' },
    ])
    expect(cells('route map EXPORT').map(([number]) => number)).toEqual(['5Changed', '10'])
    expect(screen.getByRole('alert')).toHaveFocus()
    expect(screen.getByRole('alert')).toHaveTextContent(/the order of the rules has changed/i)
    expect(screen.getByRole('button', { name: 'Add rule to EXPORT' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Edit route map EXPORT rule 10' })).toHaveAttribute('aria-disabled', 'true')
  })

  it('asks before it deletes a route map that is used', async () => {
    const config = {
      policy: POLICY,
      protocols: { bgp: { neighbor: { '192.0.2.1': { 'address-family': { 'ipv4-unicast': { 'route-map': { export: 'EXPORT' } } } } } } },
    }
    server.use(
      http.get('/api/config/tree', ({ request }) =>
        HttpResponse.json({ data: new URL(request.url).searchParams.get('path') ? POLICY : config }),
      ),
    )
    await open()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Delete route map EXPORT' })).not.toHaveAttribute('aria-disabled'),
    )
    await click('Delete route map EXPORT')
    expect(screen.getByRole('dialog')).toHaveTextContent(/still used by bgp: neighbor 192\.0\.2\.1/i)
    expect(queuedOps()).toEqual([])
    await click('Delete')
    expect(queuedOps()).toEqual([{ op: 'delete', path: ['policy', 'route-map', 'EXPORT'] }])
  })
})

it('has only the conditions and kinds of EVPN routes that the router knows', async () => {
  server.use(http.get('/api/system/info', () => HttpResponse.json({ hostname: 'r1', version: '2026.03' })))
  routerHas(['action', 'match peer', 'match evpn route-type'].map((option) => `policy route-map * rule * ${option}`))
  await open('Edit route map EXPORT rule 10')
  expect(field('BGP neighbor')).toBeInTheDocument()
  expect(screen.queryByRole('textbox', { name: 'Learned from neighbor' })).not.toBeInTheDocument()
  expect(screen.queryByText('Match by RPKI')).not.toBeInTheDocument()
  await click('Match EVPN routes')
  expect(within(choice('Kind of route')).getAllByRole('option').map((option) => option.textContent)).toEqual([
    'any',
    'MAC and IP addresses (type 2)',
    'Multicast (type 3)',
    'IP networks (type 5)',
  ])
})
