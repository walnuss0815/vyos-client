import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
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
          set: { community: { add: ['64512:1', '64512:2'] }, 'atomic-aggregate': {} },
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
        'prefix list OWN, from static, other conditions',
        'add community 64512:1 64512:2, other changes',
        'next rule',
        'own networks',
      ],
      ['20', 'deny', 'all routes', 'none', '', ''],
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
})
