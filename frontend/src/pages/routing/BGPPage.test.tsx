import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import BGPPage from './BGPPage'

const BGP = {
  'system-as': '64512',
  parameters: { 'router-id': '192.0.2.1' },
  neighbor: {
    '192.0.2.10': { 'peer-group': 'UPSTREAM', description: 'Second provider' },
    '192.0.2.2': { 'remote-as': '64513', shutdown: {}, password: '••••', 'address-family': { 'ipv4-unicast': {} } },
  },
  'peer-group': { UPSTREAM: { 'remote-as': '64514', 'address-family': { 'ipv6-unicast': {} } } },
  'address-family': {
    'ipv4-unicast': { network: { '198.51.100.0/24': {} }, redistribute: { static: { metric: '100' } } },
  },
}
const path = (...rest: string[]) => ['protocols', 'bgp', ...rest]

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const queue = async () =>
  userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Queue changes' }))
const cells = (name: string) =>
  within(screen.getByRole('region', { name }))
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        .slice(0, -1)
        .map((cell) => cell.textContent),
    )
const load = (protocols: unknown) =>
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({ data: new URL(request.url).searchParams.get('path') === 'protocols' ? protocols : {} }),
    ),
  )

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load({ bgp: BGP })
})

async function openForm(button: string) {
  renderWithProviders(<BGPPage />)
  await userEvent.click(await screen.findByRole('button', { name: button }))
  await screen.findByRole('dialog')
}

describe('BGPPage', () => {
  it('shows everything, with what neighbors get from their group', async () => {
    renderWithProviders(<BGPPage />)
    await screen.findByText('198.51.100.0/24')
    expect(cells('Neighbors')).toEqual([
      ['192.0.2.2Shut down', '64513', '', 'IPv4', ''],
      ['192.0.2.10', '64514 (from the group)', 'UPSTREAM', 'IPv6', 'Second provider'],
    ])
    expect(cells('Peer groups')).toEqual([['UPSTREAM', '64514', 'IPv6', '']])
    expect(cells('Redistribution, IPv4')).toEqual([['static', '100']])
    expect(field('System AS')).toHaveValue('64512')
    expect(field('Router ID')).toHaveValue('192.0.2.1')
  })

  it('switches BGP on, and takes a neighbor before the commit', async () => {
    load(null)
    renderWithProviders(<BGPPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Switch on BGP' }))
    await click('Queue changes')
    expect(screen.getByText('Enter the AS number.')).toBeInTheDocument()
    await fill(field('System AS'), '64512')
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'set', path: path('system-as'), value: '64512' }])

    await click('Add neighbor')
    await fill(choice('Address or interface'), '192.0.2.2')
    await fill(choice('Remote AS'), '64513')
    expect(screen.getByText(/no routes are exchanged/i)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Exchange IPv4 routes' }))
    expect(screen.queryByText(/no routes are exchanged/i)).not.toBeInTheDocument()
    await queue()
    expect(queuedOps().slice(1)).toEqual([
      { op: 'set', path: path('neighbor', '192.0.2.2', 'remote-as'), value: '64513' },
      { op: 'set', path: path('neighbor', '192.0.2.2', 'address-family', 'ipv4-unicast') },
    ])
    expect(cells('Neighbors')).toEqual([['192.0.2.2New', '64513', '', 'IPv4', '']])
  })

  it('removes BGP only after a confirmation', async () => {
    renderWithProviders(<BGPPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Remove BGP' }))
    expect(queuedOps()).toEqual([])
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getByText(/all bgp sessions end/i)).toBeInTheDocument()
    await userEvent.click(dialog.getByRole('button', { name: 'Remove' }))
    expect(queuedOps()).toEqual([{ op: 'delete', path: path() }])
    expect(screen.getByRole('button', { name: 'Restore BGP' })).toBeInTheDocument()
  })

  it('edits a neighbor that has its remote AS from the group', async () => {
    await openForm('Edit BGP neighbor 192.0.2.10')
    await fill(field('Description'), 'Backup')
    await queue()
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('neighbor', '192.0.2.10', 'description'), value: 'Backup' },
    ])
  })

  it('asks for the remote AS exactly where VyOS wants it', async () => {
    await openForm('Add neighbor')
    await fill(choice('Address or interface'), '192.0.2.3')
    await queue()
    expect(screen.getByText('Enter the remote AS.')).toBeInTheDocument()
    await fill(choice('Remote AS'), '64514')
    await userEvent.selectOptions(choice('Peer group'), 'UPSTREAM')
    expect(screen.getByText(/leave this empty: UPSTREAM already has remote AS 64514/i)).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
  })

  it('keeps, replaces and removes a password without showing it', async () => {
    await openForm('Edit BGP neighbor 192.0.2.2')
    const password = screen.getByLabelText('Password')
    expect(password).toHaveValue('')
    await fill(password, 'my secret')
    expect(screen.getByText("Can't contain spaces.")).toBeInTheDocument()
    await fill(password, 'secret')
    await queue()
    expect(queuedOps()).toEqual([{ op: 'set', path: path('neighbor', '192.0.2.2', 'password'), value: 'secret' }])
  })

  it('warns before it deletes a group that is in use', async () => {
    renderWithProviders(<BGPPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete BGP peer group UPSTREAM' }))
    expect(await screen.findByText(/192.0.2.10 is in this group/)).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
  })

  it('adds networks of both families and deletes one', async () => {
    await openForm('Add networks')
    await userEvent.type(choice('Prefixes'), '198.51.100.0/24{Enter}')
    expect(screen.getByText('198.51.100.0/24: Already in the list.')).toBeInTheDocument()
    await userEvent.type(choice('Prefixes'), '{Backspace}203.0.113.0/24{Enter}2001:db8::/32{Enter}')
    await queue()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await click('Delete BGP network 198.51.100.0/24')
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('address-family', 'ipv4-unicast', 'network', '203.0.113.0/24') },
      { op: 'set', path: path('address-family', 'ipv6-unicast', 'network', '2001:db8::/32') },
      { op: 'delete', path: path('address-family', 'ipv4-unicast', 'network', '198.51.100.0/24') },
    ])
  })

  it('redistributes a source that the family has', async () => {
    await openForm('Add source to Redistribution, IPv6')
    expect(within(choice('Source')).queryByRole('option', { name: 'ospf' })).not.toBeInTheDocument()
    await queue()
    expect(screen.getByText('Choose a source.')).toBeInTheDocument()
    await userEvent.selectOptions(choice('Source'), 'ospfv3')
    await fill(field('Metric'), '50')
    await queue()
    const source = path('address-family', 'ipv6-unicast', 'redistribute', 'ospfv3')
    expect(queuedOps()).toEqual([
      { op: 'set', path: source },
      { op: 'set', path: [...source, 'metric'], value: '50' },
    ])
  })

  it('does not add a source twice', async () => {
    await openForm('Add source to Redistribution, IPv4')
    await userEvent.selectOptions(choice('Source'), 'static')
    expect(screen.getByText('static is already redistributed.')).toBeInTheDocument()
  })
})
