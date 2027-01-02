import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import { beforeEach, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders, routerHas } from '../../test/testUtils'
import IpOptionsPage from './IpOptionsPage'

const CONFIG: Record<string, unknown> = {
  system: { ip: { protocol: { bgp: { 'route-map': 'IN' } } } },
  policy: { 'route-map': { IN: {}, OUT: {} } },
}

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const box = (name: string) => screen.getByRole('checkbox', { name })

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({ data: CONFIG[new URL(request.url).searchParams.get('path') ?? ''] ?? {} }),
    ),
  )
})

async function open() {
  renderWithProviders(<IpOptionsPage />)
  await screen.findByRole('form', { name: 'IP options settings' })
}

it('warns clearly that the router stops routing', async () => {
  await open()
  await click('Forwarding')
  await userEvent.click(box("Don't forward IPv4"))
  expect(screen.getByRole('alert')).toHaveTextContent(/passes nothing on for IPv4:.*use Safe apply/)
  await click('Queue changes')
  expect(queuedOps()).toEqual([{ op: 'set', path: ['system', 'ip', 'disable-forwarding'] }])
})

it('only takes route maps that exist', async () => {
  await open()
  const entry = within(screen.getByRole('group', { name: 'IPv4 route map 1' }))
  const routeMap = entry.getByRole('combobox', { name: 'Route map' })
  expect(routeMap).toHaveValue('IN')
  await fill(routeMap, 'NOPE')
  expect(routeMap).toHaveAccessibleDescription('There is no route map NOPE.')
  await fill(routeMap, 'OUT')

  await click('Add routing table')
  const table = within(screen.getByRole('group', { name: 'routing table 1' }))
  await fill(table.getByRole('textbox', { name: 'Table' }), '254')
  expect(table.getByRole('textbox', { name: 'Table' })).toHaveAccessibleDescription('Enter a number from 1 to 252.')
  await fill(table.getByRole('textbox', { name: 'Table' }), '100')
  await click('Queue changes')
  expect(queuedOps()).toEqual([
    { op: 'set', path: ['system', 'ip', 'protocol', 'bgp', 'route-map'], value: 'OUT' },
    { op: 'set', path: ['system', 'ip', 'import-table', '100'] },
  ])
})

it('takes any route map while their list is loading', async () => {
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      new URL(request.url).searchParams.get('path') === 'policy'
        ? delay('infinite')
        : HttpResponse.json({ data: CONFIG.system }),
    ),
  )
  await open()
  const entry = within(screen.getByRole('group', { name: 'IPv4 route map 1' }))
  await fill(entry.getByRole('combobox', { name: 'Route map' }), 'OUT')
  await click('Add routing table')
  const table = within(screen.getByRole('group', { name: 'routing table 1' }))
  await fill(table.getByRole('textbox', { name: 'Table' }), '100')
  await fill(table.getByRole('combobox', { name: 'Route map' }), 'IN')
  await click('Queue changes')
  expect(queuedOps()).toHaveLength(2)
})

it('says that options of the routing service need a restart', async () => {
  await open()
  await click('Routing service (FRR)')
  expect(screen.getByLabelText(/^Only works after a restart/)).toBeInTheDocument()
  expect(screen.queryByText(/^Only works after a restart/)).not.toBeInTheDocument()
  await userEvent.click(box('OSPFv3'))
  expect(screen.getByText(/^Only works after a restart\. Save the configuration before\./)).toBeInTheDocument()
  await userEvent.click(box('Share IPv4 connections by address and port'))
  await click('Queue changes')
  expect(queuedOps()).toEqual([
    { op: 'set', path: ['system', 'ip', 'multipath', 'layer4-hashing'] },
    { op: 'set', path: ['system', 'frr', 'snmp', 'ospf6d'] },
  ])
})

it('has only the options of the routing service that the router has', async () => {
  routerHas(['system frr profile', 'system frr descriptors'])
  await open()
  await click('Routing service (FRR)')
  expect(screen.getByRole('textbox', { name: 'Open files for each process' })).toBeInTheDocument()
  expect(screen.queryByRole('textbox', { name: /Restart a process/ })).not.toBeInTheDocument()
})
