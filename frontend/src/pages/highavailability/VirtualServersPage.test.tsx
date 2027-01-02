import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, it } from 'vitest'
import { queueChanges, usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import VirtualServersPage from './VirtualServersPage'

const HA = {
  'virtual-server': {
    web: { address: '192.0.2.80', port: '80', 'real-server': { '10.0.0.1': { port: '8080' }, '10.0.0.2': { port: '80' } } },
    sip: { fwmark: '5', algorithm: 'round-robin', 'real-server': { '10.0.0.3': { port: '5060' } } },
  },
}
const path = (...rest: string[]) => ['high-availability', 'virtual-server', ...rest]
const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: HA })))
})

async function open(button?: string) {
  renderWithProviders(<VirtualServersPage />)
  await screen.findByText('web')
  if (button) await click(button)
}

it('lists the virtual servers', async () => {
  await open()
  const rows = screen.getAllByRole('row').slice(1)
  expect(rows[0]).toHaveTextContent('sipmark 510.0.0.3 port 5060round-robin')
  expect(rows[1]).toHaveTextContent('web192.0.2.80:80 tcp10.0.0.1 port 808010.0.0.2 port 80least-connection')
  expect(screen.queryByText('High availability is paused')).not.toBeInTheDocument()
})

it('says once that high availability is paused, also while the pause is only queued', async () => {
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: { ...HA, disable: {} } })))
  await open()
  expect(screen.getAllByText('High availability is paused')).toHaveLength(1)
})

it('shows an error message when the query fails', async () => {
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
  renderWithProviders(<VirtualServersPage />)
  expect(await screen.findByText(/failed to load the high availability configuration/i)).toBeInTheDocument()
})

it('adds one with what VyOS needs', async () => {
  await open('Add virtual server')
  await fill(field('Name'), 'mail')
  await click('Queue changes')
  expect(field('Address')).toHaveAccessibleDescription('Enter an address.')
  expect(field('Port')).toHaveAccessibleDescription('Enter a port.')
  expect(screen.getByText('Add at least one server.')).toBeInTheDocument()
  await fill(field('Address'), '192.0.2.25')
  await fill(field('Port'), '25')
  await click('Add server')
  const server = within(screen.getByRole('group', { name: 'server 1' }))
  await fill(server.getByRole('textbox', { name: 'Address' }), '10.0.0.5')
  await click('Queue changes')
  expect(server.getByRole('textbox', { name: 'Port' })).toHaveAccessibleDescription('Enter a port.')
  await fill(server.getByRole('textbox', { name: 'Port' }), '2525')
  await click('Queue changes')
  expect(queuedOps()).toEqual([
    { op: 'set', path: path('mail', 'address'), value: '192.0.2.25' },
    { op: 'set', path: path('mail', 'port'), value: '25' },
    { op: 'set', path: path('mail', 'real-server', '10.0.0.5', 'port'), value: '2525' },
  ])
})

it('takes either a mark or a port', async () => {
  await open('Edit virtual server web')
  await click('By mark instead')
  await fill(field('Mark'), '7')
  expect(screen.getByText("Can't be combined with a mark.")).toBeInTheDocument()
  await userEvent.clear(screen.getAllByRole('textbox', { name: 'Port' })[0])
  await click('Remove server 2')
  await click('Queue changes')
  expect(queuedOps()).toEqual([
    { op: 'delete', path: path('web', 'port') },
    { op: 'set', path: path('web', 'fwmark'), value: '7' },
    { op: 'delete', path: path('web', 'real-server', '10.0.0.2') },
  ])
})

it('shows the queued pause at once', async () => {
  await open()
  expect(screen.queryByText('High availability is paused')).not.toBeInTheDocument()
  queueChanges([{ op: 'set', path: ['high-availability', 'disable'] }], { kind: 'changed', text: 'pause' })
  expect(await screen.findByText('High availability is paused')).toBeInTheDocument()
})
