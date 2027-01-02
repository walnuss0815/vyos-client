import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { invalidateConfigQueries } from '../../lib/invalidateConfigQueries'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders, routerHas } from '../../test/testUtils'
import GroupsPage from './GroupsPage'

const FIREWALL = {
  group: {
    'address-group': {
      SERVERS: { address: ['10.0.0.1', '10.0.0.2'], description: 'srv', include: 'MORE' },
      MORE: {},
    },
    'port-group': { WEB: { port: ['80', '443'] } },
  },
}

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: FIREWALL })))
})

async function open(button?: string) {
  renderWithProviders(<GroupsPage />)
  await screen.findByText('SERVERS')
  if (button) await click(button)
}

describe('GroupsPage', () => {
  it('lists the groups of all types', async () => {
    await open()
    expect(screen.getAllByRole('region').map((region) => within(region).getByRole('heading').textContent)).toEqual([
      'Static groups',
    ])
    expect(screen.getByRole('row', { name: /^WEB/ })).toHaveTextContent('WEBPort80, 443nothing')
    expect(screen.getByText('10.0.0.1, 10.0.0.2, all of MORE')).toBeInTheDocument()
    expect(screen.getByText('none')).toBeInTheDocument()
  })

  it('creates an IPv6 group with several members', async () => {
    await open('Add group')
    await userEvent.selectOptions(choice('Type'), 'IPv6 network group')
    // The name is only taken in another type.
    await fill(field('Name'), 'SERVERS')
    await userEvent.type(choice('Members'), '2001:db8:1::/48{Enter}2001:db8:2::/48')
    await click('Queue changes')
    const path = ['firewall', 'group', 'ipv6-network-group', 'SERVERS', 'network']
    expect(queuedOps()).toEqual([
      { op: 'set', path, value: '2001:db8:1::/48', additive: true },
      { op: 'set', path, value: '2001:db8:2::/48', additive: true },
    ])
    expect(screen.getByRole('row', { name: /IPv6 network/ })).toHaveTextContent(/^SERVERSNew/)
  })

  it('rejects what VyOS rejects', async () => {
    await open('Add group')
    await click('Queue changes')
    expect(field('Name')).toHaveAccessibleDescription('Enter a name.')
    expect(choice('Members')).toHaveAccessibleDescription('Enter at least one member.')
    await fill(field('Name'), ' SERVERS ')
    expect(field('Name')).toHaveAccessibleDescription('SERVERS already exists. Enter another one.')
    await fill(field('Name'), 'a b')
    expect(field('Name')).toHaveAccessibleDescription(/^Use only letters/)
    await userEvent.type(choice('Members'), '10.0.0.0/24{Enter}')
    expect(choice('Members')).toHaveAccessibleDescription(/^10\.0\.0\.0\/24: Enter an IPv4 address/)
  })

  it('changes the description and the members', async () => {
    await open('Edit address group SERVERS')
    await fill(field('Description'), 'Servers')
    await click('Remove 10.0.0.1')
    await userEvent.type(choice('Members'), '10.0.0.3')
    await click('Queue changes')
    const path = ['firewall', 'group', 'address-group', 'SERVERS']
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...path, 'description'], value: 'Servers' },
      { op: 'set', path: [...path, 'address'], value: '10.0.0.3', additive: true },
      { op: 'delete', path: [...path, 'address'], value: '10.0.0.1' },
    ])
  })

  it('names what still uses a group before deleting it, also what is only queued', async () => {
    const path = ['nat', 'source', 'rule', '10', 'source', 'group', 'address-group']
    usePendingChangesStore.getState().add({ op: { op: 'set', path, value: 'MORE' }, label: '' })
    await open('Delete address group MORE')
    const dialog = within(screen.getByRole('dialog', { name: 'Delete address group MORE?' }))
    expect(dialog.getByText(/^Still used by group SERVERS, source NAT rule 10\./)).toBeInTheDocument()
    await userEvent.click(dialog.getByRole('button', { name: 'Delete' }))

    expect(screen.getByRole('row', { name: /^MORE/ })).toHaveTextContent('Still in use')
    await click('Delete address group SERVERS')
    act(() => usePendingChangesStore.getState().removeMany([usePendingChangesStore.getState().changes[0].id]))
    expect(screen.getByRole('row', { name: /^MORE/ })).not.toHaveTextContent('Still in use')
  })

  it('shows who is in the dynamic groups on request, until the next commit', async () => {
    const groups = { 'address-group': { SCANNERS: {} }, 'ipv6-address-group': { 'SCANNERS-6': {} } }
    const members = [
      { group: 'SCANNERS', address: '192.0.2.7', expiresSeconds: 3599 },
      { group: 'SCANNERS-6', address: '2001:db8::7' },
    ]
    server.use(
      http.get('/api/config/tree', () => HttpResponse.json({ data: { group: { 'dynamic-group': groups } } })),
      http.get('/api/firewall/dynamic-groups/members', () => HttpResponse.json({ members })),
    )
    const { queryClient } = renderWithProviders(<GroupsPage />)
    const section = within(await screen.findByRole('region', { name: 'Dynamic groups' }))
    const memberRows = () => within(section.getAllByRole('table')[1]).getAllByRole('row').slice(1)
    expect(section.getAllByRole('table')).toHaveLength(1)

    await click('Show members')
    await section.findByText('192.0.2.7')
    expect(memberRows().map((row) => row.textContent)).toEqual([
      '192.0.2.7SCANNERS59m 59s',
      '2001:db8::7SCANNERS-6stays',
    ])

    act(() => invalidateConfigQueries(queryClient))
    await waitFor(() => expect(section.getAllByRole('table')).toHaveLength(1))
    expect(section.getByRole('button', { name: 'Show members' })).toBeInTheDocument()
  })

  it('tells what fills a dynamic group and what uses it', async () => {
    const rule = (raw: object) => ({ ipv4: { input: { filter: { rule: { '10': raw } } } } })
    const firewall = {
      group: { 'dynamic-group': { 'address-group': { SEEN: {} } } },
      ...rule({ 'add-address-to-group': { 'source-address': { 'address-group': 'SEEN' } } }),
    }
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: firewall })))
    renderWithProviders(<GroupsPage />)
    expect(await screen.findByRole('row', { name: /^SEEN/ })).toHaveTextContent('SEENIPv4IPv4 rule 10 of inputnothing')
    await click('Delete dynamic group SEEN')
    expect(screen.getByText(/^Still used by IPv4 rule 10 of input\./)).toBeInTheDocument()
  })

  it('creates a dynamic group that has no members in the configuration', async () => {
    await open('Add group')
    await userEvent.selectOptions(choice('Type'), 'Dynamic IPv6 group')
    expect(screen.queryByRole('combobox', { name: 'Members' })).not.toBeInTheDocument()
    await fill(field('Name'), 'SEEN')
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'set', path: ['firewall', 'group', 'dynamic-group', 'ipv6-address-group', 'SEEN'] }])
    // Nobody can be in it before the commit.
    expect(screen.queryByRole('button', { name: 'Show members' })).not.toBeInTheDocument()
  })

  it('creates and edits a remote group without ever showing or resending its login', async () => {
    const path = ['firewall', 'group', 'remote-group', 'LIST']
    await open('Add group')
    await userEvent.selectOptions(choice('Type'), 'Remote group')
    await fill(field('Name'), 'LIST')
    await click('Queue changes')
    expect(field('Address of the list')).toHaveAccessibleDescription('Enter an address.')
    await fill(field('Address of the list'), 'ftp://example.com/a')
    expect(field('Address of the list')).toHaveAccessibleDescription(/^Enter an address like https/)
    await fill(field('Address of the list'), 'https://bob:hunter2@example.com/a')
    await click('Queue changes')
    const url = { op: 'set', path: [...path, 'url'], value: 'https://bob:hunter2@example.com/a' }
    expect(queuedOps()).toEqual([url])
    expect(screen.getByRole('row', { name: /^LIST/ })).toHaveTextContent('https://••••••••@example.com/adefault')

    await click('Edit remote group LIST')
    expect(field('Address of the list')).toHaveValue('https://••••••••@example.com/a')
    await fill(field('Load every'), '4h')
    await click('Queue changes')
    expect(queuedOps()).toEqual([url, { op: 'set', path: [...path, 'interval'], value: '4h' }])

    await click('Edit remote group LIST')
    await fill(field('Address of the list'), 'https://••••••••@example.com/b')
    expect(field('Address of the list')).toHaveAccessibleDescription(/^Enter the user name and password again/)
  })

  it('includes other groups, but none that would include itself', async () => {
    await open('Edit address group MORE')
    // SERVERS includes MORE already.
    await userEvent.click(choice('Members of other groups'))
    expect(screen.queryByRole('option', { name: 'SERVERS' })).not.toBeInTheDocument()
    await userEvent.type(choice('Members of other groups'), 'SERVERS{Enter}')
    expect(choice('Members of other groups')).toHaveAccessibleDescription('SERVERS: It would include itself.')
    await click('Remove SERVERS')
    await click('Cancel')

    await click('Add group')
    await fill(field('Name'), 'ALL')
    await userEvent.click(choice('Members of other groups'))
    await userEvent.click(await screen.findByRole('option', { name: 'SERVERS' }))
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: ['firewall', 'group', 'address-group', 'ALL', 'include'], value: 'SERVERS', additive: true },
    ])
  })

  it('has no dynamic groups if there are none', async () => {
    await open()
    expect(screen.queryByRole('region', { name: 'Dynamic groups' })).not.toBeInTheDocument()
  })

  it('deletes a group that nothing uses at once', async () => {
    await open('Delete port group WEB')
    expect(queuedOps()).toEqual([{ op: 'delete', path: ['firewall', 'group', 'port-group', 'WEB'] }])
  })
})

it('has no time for a remote group on a router without the option', async () => {
  routerHas(['firewall group remote-group * url', 'firewall group remote-group * description'])
  server.use(
    http.get('/api/config/tree', () =>
      HttpResponse.json({ data: { group: { 'remote-group': { SERVERS: { url: 'https://example.com/a' } } } } }),
    ),
  )
  await open()
  expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).not.toContain('Interval')
  await click('Add group')
  await userEvent.selectOptions(choice('Type'), 'Remote group')
  expect(field('Address of the list')).toBeInTheDocument()
  expect(screen.queryByLabelText('Load every')).not.toBeInTheDocument()
})
