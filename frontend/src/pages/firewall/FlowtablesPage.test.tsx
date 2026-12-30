import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders, routerHas } from '../../test/testUtils'
import FlowtablesPage from './FlowtablesPage'

const FIREWALL = {
  flowtable: { FAST: { interface: ['eth0', 'eth1'], description: 'Internet' }, IDLE: { interface: 'eth2' } },
  ipv4: {
    forward: {
      filter: {
        rule: {
          '5': { action: 'offload', 'offload-target': 'FAST' },
          '6': { action: 'offload', 'offload-target': 'IDLE', disable: {} },
        },
      },
    },
  },
}

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const drawer = () => within(screen.getByRole('dialog'))

beforeEach(async () => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      const path = new URL(request.url).searchParams.get('path')
      return HttpResponse.json({ data: path === 'firewall' ? FIREWALL : {} })
    }),
  )
  renderWithProviders(<FlowtablesPage />)
  await screen.findByText('Internet')
})

it('shows what uses the flowtables, and warns about those without a use', () => {
  const rows = screen.getAllByRole('row').slice(1).map((row) =>
    within(row).getAllByRole('cell').slice(0, -1).map((cell) => cell.textContent),
  )
  expect(rows).toEqual([
    ['FAST', 'eth0, eth1', 'software', 'IPv4 rule 5 of forward', 'Internet'],
    ['IDLE', 'eth2', 'software', 'IPv4 rule 6 of forward (disabled)', ''],
  ])
  expect(screen.getByText(/^IDLE does nothing yet/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'IPv6' })).toHaveAttribute('href', '/firewall/rulesets/ipv6/base/forward')
})

it('adds a flowtable', async () => {
  await click('Add flowtable')
  await fill(drawer().getByRole('textbox', { name: 'Name' }), 'LAN')
  await click('Queue changes')
  const interfaces = drawer().getByRole('combobox', { name: 'Interfaces' })
  expect(interfaces).toHaveAccessibleDescription('Choose at least one interface.')
  await userEvent.type(interfaces, 'eth1{Enter}')
  expect(interfaces).toHaveAccessibleDescription('eth1: Already in the flowtable FAST.')
  await click('Remove eth1')
  await userEvent.type(interfaces, 'eth3{Enter}')
  await userEvent.selectOptions(drawer().getByRole('combobox', { name: 'Offload' }), 'hardware')
  expect(drawer().getByText(/^Most network cards can't do this/)).toBeInTheDocument()
  await click('Queue changes')
  const path = ['firewall', 'flowtable', 'LAN']
  expect(queuedOps()).toEqual([
    { op: 'set', path: [...path, 'interface'], value: 'eth3', additive: true },
    { op: 'set', path: [...path, 'offload'], value: 'hardware' },
  ])
  expect(screen.getByText(/^IDLE, LAN do nothing yet/)).toBeInTheDocument()
})

it('names what uses a flowtable before it deletes it', async () => {
  await click('Delete flowtable IDLE')
  expect(drawer().getByText(/^Still used by IPv4 rule 6 of forward \(disabled\)\./)).toBeInTheDocument()
  await click('Delete')
  expect(queuedOps()).toEqual([{ op: 'delete', path: ['firewall', 'flowtable', 'IDLE'] }])
  expect(screen.getByText('Still in use')).toBeInTheDocument()
})

it('names the setting for established connections only if the router has it', async () => {
  expect(screen.getByText(/or the setting for established connections in/)).toBeInTheDocument()
  cleanup()
  routerHas(['firewall flowtable * interface'])
  renderWithProviders(<FlowtablesPage />)
  await screen.findByText('Internet')
  expect(screen.queryByText(/setting for established connections/)).not.toBeInTheDocument()
  expect(screen.getByText(/ruleset forward\s*, to send connections there/)).toBeInTheDocument()
})
