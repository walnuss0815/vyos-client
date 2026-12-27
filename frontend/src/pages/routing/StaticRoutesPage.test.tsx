import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { describeEntry } from '../../lib/describeChanges'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import StaticRoutesPage from './StaticRoutesPage'

const PROTOCOLS = {
  static: {
    route: {
      '0.0.0.0/0': { 'next-hop': { '203.0.113.1': {} } },
      '10.10.0.0/16': {
        'next-hop': { '192.0.2.1': { distance: '10' }, '192.0.2.2': { disable: {}, bfd: {} } },
        reject: { distance: '250', tag: '7' },
      },
      '10.9.0.0/16': { 'dhcp-interface': 'eth0', interface: { wg0: {} } },
    },
    route6: { '2001:db8::/32': { blackhole: {} } },
  },
}
const path = (destination: string, ...rest: string[]) => ['protocols', 'static', 'route', destination, ...rest]

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const entry = (name: string) => within(screen.getByRole('group', { name }))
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

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({ data: new URL(request.url).searchParams.get('path') === 'protocols' ? PROTOCOLS : {} }),
    ),
  )
})

async function openForm(button: string) {
  renderWithProviders(<StaticRoutesPage />)
  await userEvent.click(await screen.findByRole('button', { name: button }))
  await screen.findByRole('dialog')
}

describe('StaticRoutesPage', () => {
  it('lists the routes of both families with all their paths', async () => {
    renderWithProviders(<StaticRoutesPage />)
    await screen.findByText('0.0.0.0/0')
    expect(cells('IPv4 routes')).toEqual([
      ['0.0.0.0/0Default route', '203.0.113.1'],
      ['10.9.0.0/16', 'wg0DHCP gateway on eth0'],
      ['10.10.0.0/16', '192.0.2.1 distance 10192.0.2.2 (disabled)reject distance 250 tag 7'],
    ])
    expect(cells('IPv6 routes')).toEqual([['2001:db8::/32', 'blackhole']])
  })

  it('adds a route with several paths in one go', async () => {
    await openForm('Add IPv4 route')
    await waitFor(() => expect(field('Destination')).toHaveFocus())
    await fill(field('Destination'), '198.51.100.0/24')
    await click('Add next hop')
    await fill(entry('next hop 1').getByRole('textbox', { name: 'Address' }), '192.0.2.1')
    await click('Add next hop')
    await fill(entry('next hop 2').getByRole('textbox', { name: 'Address' }), '192.0.2.2')
    await fill(entry('next hop 2').getByRole('textbox', { name: 'Distance' }), '10')
    await click('Queue changes')
    const base = path('198.51.100.0/24', 'next-hop')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...base, '192.0.2.1'] },
      { op: 'set', path: [...base, '192.0.2.2', 'distance'], value: '10' },
    ])
    expect(describeEntry(usePendingChangesStore.getState().changes)).toEqual({
      kind: 'new',
      text: 'static route 198.51.100.0/24',
    })
    expect(cells('IPv4 routes')).toContainEqual(['198.51.100.0/24New', '192.0.2.1192.0.2.2 distance 10'])
  })

  it('changes the distance and disables a path, which the list shows at once', async () => {
    await openForm('Edit static route 10.10.0.0/16')
    const first = entry('next hop 1')
    expect(first.getByRole('textbox', { name: 'Address' })).toBeDisabled()
    await fill(first.getByRole('textbox', { name: 'Distance' }), '20')
    await userEvent.click(first.getByRole('checkbox', { name: 'Disabled' }))
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('10.10.0.0/16', 'next-hop', '192.0.2.1', 'distance'), value: '20' },
      { op: 'set', path: path('10.10.0.0/16', 'next-hop', '192.0.2.1', 'disable') },
    ])
    expect(cells('IPv4 routes')[2]).toEqual([
      '10.10.0.0/16Changed',
      '192.0.2.1 distance 20 (disabled)192.0.2.2 (disabled)reject distance 250 tag 7',
    ])
  })

  it('switches from reject to blackhole and keeps the options', async () => {
    await openForm('Edit static route 10.10.0.0/16')
    expect(choice('Drop')).toHaveValue('reject')
    await userEvent.selectOptions(choice('Drop'), 'blackhole')
    expect(field('Tag')).toHaveValue('7')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('10.10.0.0/16', 'blackhole') },
      { op: 'set', path: path('10.10.0.0/16', 'blackhole', 'distance'), value: '250' },
      { op: 'set', path: path('10.10.0.0/16', 'blackhole', 'tag'), value: '7' },
      { op: 'delete', path: path('10.10.0.0/16', 'reject') },
    ])
  })

  it('checks the input', async () => {
    await openForm('Add IPv4 route')
    await click('Queue changes')
    expect(screen.getByText('Enter a destination.')).toBeInTheDocument()
    expect(screen.getByText('Add at least one path, here or below.')).toBeInTheDocument()

    await fill(field('Destination'), '10.9.0.0/16')
    expect(screen.getByText('10.9.0.0/16 already exists.')).toBeInTheDocument()
    await fill(field('Destination'), '10.9.0.1/16')
    expect(screen.getByText('Use 10.9.0.0/16 for the whole network.')).toBeInTheDocument()

    await click('Add next hop')
    expect(screen.getByText('Fill this in, or remove the entry.')).toBeInTheDocument()
    await fill(field('Address'), '2001:db8::1')
    expect(screen.getByText('Enter an IPv4 address.')).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
  })

  it('offers a DHCP gateway only for IPv4, like VyOS', async () => {
    await openForm('Add IPv6 route')
    expect(screen.queryByRole('combobox', { name: 'Gateway from DHCP on' })).not.toBeInTheDocument()
  })

  it('warns about changes to the default route', async () => {
    await openForm('Add IPv4 route')
    expect(screen.queryByText(/this is the default route/i)).not.toBeInTheDocument()
    await fill(field('Destination'), '0.0.0.0/0')
    expect(screen.getByText(/this is the default route/i)).toBeInTheDocument()
  })

  it('asks before it deletes the default route, but not another one', async () => {
    renderWithProviders(<StaticRoutesPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete static route 10.9.0.0/16' }))
    expect(queuedOps()).toEqual([{ op: 'delete', path: path('10.9.0.0/16') }])

    await click('Delete static route 0.0.0.0/0')
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getByText(/lose its internet access/)).toBeInTheDocument()
    expect(queuedOps()).toHaveLength(1)
    await userEvent.click(dialog.getByRole('button', { name: 'Delete' }))
    expect(queuedOps()[1]).toEqual({ op: 'delete', path: path('0.0.0.0/0') })
  })
})
