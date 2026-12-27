import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import ListsPage from './ListsPage'

const POLICY = {
  'as-path-list': { TRANSIT: { rule: { '10': { action: 'permit', regex: '^64512' } } } },
  'community-list': { BLACKHOLE: { rule: { '10': { action: 'deny', regex: 'blackhole' } } } },
}

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const section = (name: string) => within(screen.getByRole('region', { name }))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: POLICY })))
})

async function open(button?: string) {
  renderWithProviders(<ListsPage />)
  await screen.findByRole('region', { name: 'AS paths' })
  if (button) await click(button)
}

describe('ListsPage', () => {
  it('shows the lists of all kinds', async () => {
    await open()
    expect(section('AS paths').getByText('^64512')).toBeInTheDocument()
    expect(section('Communities').getByText('blackhole')).toBeInTheDocument()
    expect(section('Extended communities').getByText('No extended community lists yet.')).toBeInTheDocument()
    expect(section('Large communities').getByText('No large community lists yet.')).toBeInTheDocument()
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
})
