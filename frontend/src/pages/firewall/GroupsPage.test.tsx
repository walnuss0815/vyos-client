import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { invalidateConfigQueries } from '../../lib/invalidateConfigQueries'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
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
  it('has a table for each type in use', async () => {
    await open()
    expect(screen.getAllByRole('region').map((region) => within(region).getByRole('heading').textContent)).toEqual([
      'Address groups',
      'Port groups',
    ])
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
    expect(screen.getByRole('region', { name: 'IPv6 network groups' })).toHaveTextContent('SERVERSNew')
  })

  it('rejects what VyOS rejects', async () => {
    await open('Add group')
    await click('Queue changes')
    expect(field('Name')).toHaveAccessibleDescription('Enter a name.')
    expect(choice('Members')).toHaveAccessibleDescription('Enter at least one member.')
    await fill(field('Name'), ' SERVERS ')
    expect(field('Name')).toHaveAccessibleDescription('SERVERS already exists.')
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
    expect(section.getByText('Firewall rules add addresses to: SCANNERS, SCANNERS-6')).toBeInTheDocument()
    expect(screen.queryByText('No groups yet.')).not.toBeInTheDocument()
    expect(section.queryByRole('table')).not.toBeInTheDocument()

    await click('Show members')
    await section.findByText('192.0.2.7')
    expect(section.getAllByRole('row').slice(1).map((row) => row.textContent)).toEqual([
      '192.0.2.7SCANNERS59m 59s',
      '2001:db8::7SCANNERS-6stays',
    ])

    act(() => invalidateConfigQueries(queryClient))
    await waitFor(() => expect(section.queryByRole('table')).not.toBeInTheDocument())
    expect(section.getByRole('button', { name: 'Show members' })).toBeInTheDocument()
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
