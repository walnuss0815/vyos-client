import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { describeEntry, groupChanges } from '../../lib/describeChanges'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import PrefixListsPage from './PrefixListsPage'

const POLICY = {
  'prefix-list': {
    OWN: {
      description: 'our networks',
      rule: {
        '20': { action: 'deny', prefix: '10.0.0.0/8', ge: '16', le: '24' },
        '5': { action: 'permit', prefix: '192.0.2.0/24', description: 'office' },
        '30': { action: 'permit', prefix: '10.0.0.0/8', le: '32' },
      },
    },
  },
  'prefix-list6': { OWN6: { rule: { '10': { action: 'permit', prefix: '2001:db8::/32', ge: '48' } } } },
}
const PATH = ['policy', 'prefix-list', 'OWN']

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const card = (name: string) => within(screen.getByRole('group', { name }))
const cells = (name: string) =>
  card(name)
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        .slice(0, -1)
        .map((cell) => cell.textContent),
    )
const load = (data: unknown) => server.use(http.get('/api/config/tree', () => HttpResponse.json({ data })))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load(POLICY)
})

async function open(button?: string) {
  renderWithProviders(<PrefixListsPage />)
  await screen.findByRole('region', { name: 'IPv4 prefix lists' })
  if (button) await click(button)
}

describe('PrefixListsPage', () => {
  it('shows the lists of both families with their rules by number', async () => {
    await open()
    expect(screen.getByText('our networks')).toBeInTheDocument()
    expect(cells('IPv4 prefix list OWN')).toEqual([
      ['5', 'permit', '192.0.2.0/24', 'exact', 'office'],
      ['20', 'deny', '10.0.0.0/8', '16 to 24', ''],
      ['30', 'permit', '10.0.0.0/8', '8 to 32', ''],
    ])
    expect(cells('IPv6 prefix list OWN6')).toEqual([['10', 'permit', '2001:db8::/32', '48 to 128', '']])
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<PrefixListsPage />)
    expect(await screen.findByText(/failed to load policy configuration/i)).toBeInTheDocument()
  })

  it('adds a list and its first rule before a commit', async () => {
    await open('Add IPv4 prefix list')
    await fill(field('Name'), 'NEW')
    await click('Queue changes')
    expect(card('IPv4 prefix list NEW').getByText('No rules yet.')).toBeInTheDocument()

    await click('Add rule to NEW')
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Action' })).toHaveFocus())
    expect(field('Rule number')).toHaveValue('10')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Action' }), 'deny')
    await fill(field('Prefix'), '198.51.100.0/24')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: ['policy', 'prefix-list', 'NEW'] },
      { op: 'set', path: ['policy', 'prefix-list', 'NEW', 'rule', '10', 'action'], value: 'deny' },
      { op: 'set', path: ['policy', 'prefix-list', 'NEW', 'rule', '10', 'prefix'], value: '198.51.100.0/24' },
    ])
    expect(groupChanges(usePendingChangesStore.getState().changes).map(describeEntry)).toEqual([
      { kind: 'new', text: 'IPv4 prefix list NEW' },
      { kind: 'new', text: 'IPv4 prefix list NEW rule 10' },
    ])

    await click('Delete IPv4 prefix list NEW')
    expect(queuedOps()).toEqual([])
  })

  it('checks the name', async () => {
    await open('Add IPv4 prefix list')
    await fill(field('Name'), 'OWN')
    expect(field('Name')).toHaveAccessibleDescription('OWN already exists. Enter another one.')
    await fill(field('Name'), 'a b')
    expect(field('Name')).toHaveAccessibleDescription(/use only letters/i)
  })

  it('needs an action and a prefix', async () => {
    await open('Add rule to OWN')
    expect(field('Rule number')).toHaveValue('40')
    await click('Queue changes')
    expect(screen.getByRole('combobox', { name: 'Action' })).toHaveAccessibleDescription('Choose an action.')
    expect(field('Prefix')).toHaveAccessibleDescription('Enter a prefix.')
    expect(queuedOps()).toEqual([])
  })

  it('counts rules that are already queued', async () => {
    await open()
    for (let i = 0; i < 2; i++) {
      await click('Add rule to OWN')
      await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Action' }), 'permit')
      await fill(field('Prefix'), '198.51.100.0/24')
      await click('Queue changes')
    }
    expect(queuedOps().map((op) => op.path[4])).toEqual(['40', '40', '50', '50'])
  })

  it('checks the lengths against the prefix', async () => {
    await open('Edit IPv4 prefix list OWN rule 20')
    await fill(field('Shortest length (ge)'), '7')
    expect(field('Shortest length (ge)')).toHaveAccessibleDescription('Enter a number from 8 to 32.')
    await fill(field('Shortest length (ge)'), '25')
    expect(field('Longest length (le)')).toHaveAccessibleDescription("Can't be below the shortest length.")
  })

  it('changes and deletes rules', async () => {
    await open('Edit IPv4 prefix list OWN rule 5')
    expect(field('Rule number')).toHaveAttribute('readonly')
    await fill(field('Prefix'), '198.51.100.0/24')
    await click('Queue changes')
    await click('Delete IPv4 prefix list OWN rule 20')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'rule', '5', 'prefix'], value: '198.51.100.0/24' },
      { op: 'delete', path: [...PATH, 'rule', '20'] },
    ])
    expect(cells('IPv4 prefix list OWN').map(([number]) => number)).toEqual(['5Changed', '20To be deleted', '30'])
  })

  it('changes and deletes a list', async () => {
    await open('Edit IPv4 prefix list OWN')
    await userEvent.clear(field('Description'))
    await click('Queue changes')
    await click('Delete IPv4 prefix list OWN')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: [...PATH, 'description'] },
      { op: 'delete', path: PATH },
    ])
    expect(card('IPv4 prefix list OWN').queryByRole('table')).not.toBeInTheDocument()
  })
})
