import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { describeEntry } from '../../lib/describeChanges'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import LocalRoutePage from './LocalRoutePage'

const POLICY = {
  'local-route': {
    rule: {
      '100': {
        protocol: 'tcp',
        source: { address: ['192.0.2.0/24', '198.51.100.1'], port: '80' },
        set: { table: '100' },
      },
      '20': { fwmark: '7', 'inbound-interface': 'eth1', destination: { address: '203.0.113.1' }, set: { vrf: 'red' } },
    },
  },
}
const rulePath = (number: string, ...rest: string[]) => ['policy', 'local-route', 'rule', number, ...rest]

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const load = (policy: unknown) =>
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      const path = new URL(request.url).searchParams.get('path')
      const data = path === 'policy' ? policy : path === 'vrf' ? { name: { red: { table: '200' } } } : {}
      return HttpResponse.json({ data })
    }),
  )

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load(POLICY)
})
const section = (name: string) => within(screen.getByRole('region', { name }))
const cells = (name: string) =>
  section(name)
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        .slice(0, -1)
        .map((cell) => cell.textContent),
    )

async function openForm(button: string) {
  renderWithProviders(<LocalRoutePage />)
  // An empty list has a second button.
  await userEvent.click((await screen.findAllByRole('button', { name: button }))[0])
  await waitFor(() => expect(choice('Source addresses')).toHaveFocus())
}

describe('LocalRoutePage', () => {
  it('lists the rules of both families by number', async () => {
    renderWithProviders(<LocalRoutePage />)
    await screen.findByText('table 100')
    expect(cells('IPv4 rules')).toEqual([
      ['20', 'any', '203.0.113.1', 'from eth1, mark 7', 'VRF red'],
      ['100', '192.0.2.0/24, 198.51.100.1 :80', 'any', 'tcp', 'table 100'],
    ])
    expect(section('IPv6 rules').getByText('No IPv6 rules yet.')).toBeInTheDocument()
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<LocalRoutePage />)
    expect(await screen.findByText(/failed to load policy configuration/i)).toBeInTheDocument()
  })

  it('adds a rule with several addresses in one go', async () => {
    await openForm('Add IPv4 rule')
    expect(field('Rule number')).toHaveValue('110')
    await userEvent.type(choice('Source addresses'), '192.0.2.1{Enter}192.0.2.2')
    await fill(choice('Routing table'), 'main')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: rulePath('110', 'source', 'address'), value: '192.0.2.1', additive: true },
      { op: 'set', path: rulePath('110', 'source', 'address'), value: '192.0.2.2', additive: true },
      { op: 'set', path: rulePath('110', 'set', 'table'), value: 'main' },
    ])
    expect(describeEntry(usePendingChangesStore.getState().changes)).toEqual({
      kind: 'new',
      text: 'IPv4 local route rule 110',
    })
    expect(cells('IPv4 rules')[2]).toEqual(['110New', '192.0.2.1, 192.0.2.2', 'any', 'none', 'table main'])
  })

  it('needs a condition and a target', async () => {
    await openForm('Add IPv4 rule')
    await click('Queue changes')
    expect(choice('Source addresses')).toHaveAccessibleDescription(/enter at least one condition/i)
    expect(choice('Routing table')).toHaveAccessibleDescription('Enter a routing table or a VRF.')
    expect(queuedOps()).toEqual([])
  })

  it('rejects what VyOS rejects', async () => {
    await openForm('Add IPv4 rule')
    await fill(field('Rule number'), '32766')
    expect(field('Rule number')).toHaveAccessibleDescription('Enter a number from 1 to 32765.')
    await fill(choice('Source addresses'), '2001:db8::1')
    expect(choice('Source addresses')).toHaveAccessibleDescription(/^2001:db8::1: Enter an address/)
    await fill(field('Source port'), '80-90')
    expect(field('Source port')).toHaveAccessibleDescription('Enter a number from 1 to 65535.')
    await fill(choice('Routing table'), '100')
    await fill(choice('VRF'), 'red')
    expect(choice('VRF')).toHaveAccessibleDescription("Can't be combined with a routing table.")
  })

  it('has separate numbers and addresses for IPv6', async () => {
    await openForm('Add IPv6 rule')
    expect(field('Rule number')).toHaveValue('10')
    await userEvent.type(choice('Destination addresses'), '2001:db8::/32{Enter}')
    await userEvent.click(choice('VRF'))
    await userEvent.click(await screen.findByRole('option', { name: 'red' }))
    await click('Queue changes')
    const path = ['policy', 'local-route6', 'rule', '10']
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...path, 'destination', 'address'], value: '2001:db8::/32', additive: true },
      { op: 'set', path: [...path, 'set', 'vrf'], value: 'red' },
    ])
  })

  it('changes a rule', async () => {
    await openForm('Edit IPv4 local route rule 100')
    await click('Remove 192.0.2.0/24')
    await userEvent.clear(field('Source port'))
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: rulePath('100', 'source', 'address'), value: '192.0.2.0/24' },
      { op: 'delete', path: rulePath('100', 'source', 'port') },
    ])
    expect(cells('IPv4 rules')[1]).toEqual(['100Changed', '198.51.100.1', 'any', 'tcp', 'table 100'])
  })

  it('deletes a rule', async () => {
    renderWithProviders(<LocalRoutePage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete IPv4 local route rule 100' }))
    expect(queuedOps()).toEqual([{ op: 'delete', path: rulePath('100') }])
  })
})
