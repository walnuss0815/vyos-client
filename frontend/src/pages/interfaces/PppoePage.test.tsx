import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import PppoePage from './PppoePage'

const INTERFACES = {
  ethernet: { eth0: { address: 'dhcp', vif: { '7': {} } }, eth1: {}, eth2: {} },
  bridge: { br0: { member: { interface: { eth2: {} } } } },
  pppoe: {
    pppoe0: {
      description: 'Fiber',
      'source-interface': 'eth0.7',
      authentication: { username: 'me@isp', password: '••••••••' },
    },
    pppoe1: { 'source-interface': 'eth1', 'no-default-route': {} },
    pppoe2: { 'source-interface': 'eth1', disable: {} },
  },
}
const PPPOE0 = ['interfaces', 'pppoe', 'pppoe0']

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const check = (name: string) => userEvent.click(screen.getByRole('checkbox', { name }))
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const row = (name: string) => screen.getByRole('cell', { name: new RegExp(`^${name}`) }).closest('tr')!

const loadLive = (address = '198.51.100.7') =>
  server.use(
    http.get('/api/interfaces', () =>
      HttpResponse.json({
        interfaces: [
          {
            name: 'pppoe0',
            mtu: 1492,
            operState: 'unknown',
            adminState: 'up',
            addresses: [{ family: 'inet', address, prefixLen: 32, scope: 'global' }],
          },
        ],
      }),
    ),
  )

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [], droppedSecretPaths: [] })
  sessionStorage.clear()
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({ data: new URL(request.url).searchParams.get('path') === 'interfaces' ? INTERFACES : {} }),
    ),
    http.get('/api/interfaces/pppoe0/link-changes', () =>
      HttpResponse.json({ ups: 1, downs: 1, upSince: '2026-12-28 18:53:16' }),
    ),
  )
  loadLive()
})

async function open(button: string) {
  renderWithProviders(<PppoePage />)
  await screen.findByRole('cell', { name: /^pppoe0/ })
  // The buttons wait until the page knows which interface the browser is connected through.
  const target = screen.getByRole('button', { name: button })
  await waitFor(() => expect(target).not.toHaveAttribute('aria-disabled', 'true'))
  await userEvent.click(target)
}

it('shows the connections with their state', async () => {
  renderWithProviders(<PppoePage />)
  expect(await screen.findByText('since 2026-12-28 18:53:16, router time')).toBeInTheDocument()
  expect(row('pppoe0')).toHaveTextContent(/Connected.*198\.51\.100\.7eth0\.7me@ispFiber/)
  expect(row('pppoe1')).toHaveTextContent('Not connected')
  expect(row('pppoe2')).toHaveTextContent('Disabled')
  expect(row('pppoe2')).not.toHaveTextContent(/connected/i)
})

it('claims nothing if the live state fails to load', async () => {
  server.use(http.get('/api/interfaces', () => HttpResponse.json({ error: 'x' }, { status: 502 })))
  renderWithProviders(<PppoePage />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load the state of the connections.')
  expect(row('pppoe0')).not.toHaveTextContent(/connected/i)
})

it('adds a connection, and says what is missing', async () => {
  await open('Add connection')
  await waitFor(() => expect(field('Name')).toHaveValue('pppoe3'))
  expect(screen.getByRole('alert')).toHaveTextContent(/default route/)
  await fill(field('User name'), 'new@isp')
  await click('Queue changes')
  expect(screen.getByText('Enter the password for the user name.')).toBeInTheDocument()
  expect(screen.getByText('Enter an interface.')).toBeInTheDocument()

  await fill(screen.getByLabelText(/^Password/), 'secret')
  await fill(choice('Connect through'), 'eth2')
  expect(screen.getByText('eth2 is a member of br0. Choose br0 instead.')).toBeInTheDocument()
  await fill(choice('Connect through'), 'eth0')
  expect(screen.getByText(/eth0 also has addresses of its own \(dhcp\)/)).toBeInTheDocument()
  await click('DNS and default route')
  await fill(field('Distance of the default route'), '20')
  await click('Queue changes')

  const path = (...rest: string[]) => ['interfaces', 'pppoe', 'pppoe3', ...rest]
  expect(queuedOps()).toEqual([
    { op: 'set', path: path('source-interface'), value: 'eth0' },
    { op: 'set', path: path('authentication', 'username'), value: 'new@isp' },
    { op: 'set', path: path('authentication', 'password'), value: 'secret' },
    { op: 'set', path: path('default-route-distance'), value: '20' },
  ])
  expect(row('pppoe3')).toHaveTextContent('New')
  expect(document.body.textContent).not.toContain('secret')
})

it('changes options without touching the password', async () => {
  await open('Edit PPPoE connection pppoe0')
  expect(screen.queryByText(/can change the default route/)).not.toBeInTheDocument()
  await click('Packet size (MTU)')
  await fill(field('MRU'), '1500')
  expect(screen.getByText("Can't be larger than the MTU, which is 1492.")).toBeInTheDocument()
  await fill(field('MTU'), '1500')
  await click('Connecting')
  await check('Connect only when needed')
  await fill(choice('VRF'), 'red')
  await click('Queue changes')
  expect(screen.getByText('Not possible together with "Connect only when needed".')).toBeInTheDocument()
  await fill(choice('VRF'), '')
  await check('Get an IPv6 address with DHCPv6')
  expect(screen.getByText(/PPPoE has no IPv6 at all without it/)).toBeInTheDocument()
  await click('Queue changes')
  expect(queuedOps()).toEqual([
    { op: 'set', path: [...PPPOE0, 'address'], value: 'dhcpv6', additive: true },
    { op: 'set', path: [...PPPOE0, 'mtu'], value: '1500' },
    { op: 'set', path: [...PPPOE0, 'mru'], value: '1500' },
    { op: 'set', path: [...PPPOE0, 'connect-on-demand'] },
  ])
})

it('asks before the default route is deleted, and not for other connections', async () => {
  await open('Delete PPPoE connection pppoe0')
  const dialog = screen.getByRole('dialog')
  expect(dialog).toHaveTextContent('The router has a default route through pppoe0.')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))
  await click('Delete PPPoE connection pppoe1')
  expect(queuedOps()).toEqual([
    { op: 'delete', path: PPPOE0 },
    { op: 'delete', path: ['interfaces', 'pppoe', 'pppoe1'] },
  ])
})

it('warns if the browser is connected through it', async () => {
  // jsdom's address is localhost.
  loadLive('localhost')
  await open('Edit PPPoE connection pppoe0')
  expect(await screen.findByText(/connected to this app through pppoe0/i)).toBeInTheDocument()
})

it('asks before the connection is disabled that brings the default route, and not for another', async () => {
  await open('Disable PPPoE connection pppoe0')
  const dialog = screen.getByRole('dialog')
  expect(dialog).toHaveTextContent('The router has a default route through pppoe0.')
  expect(queuedOps()).toEqual([])
  await userEvent.click(within(dialog).getByRole('button', { name: 'Disable' }))
  await click('Disable PPPoE connection pppoe1')
  expect(queuedOps()).toEqual([
    { op: 'set', path: [...PPPOE0, 'disable'] },
    { op: 'set', path: ['interfaces', 'pppoe', 'pppoe1', 'disable'] },
  ])
})

it('asks before a connection is enabled that brings a default route', async () => {
  await open('Enable PPPoE connection pppoe2')
  const dialog = screen.getByRole('dialog')
  expect(dialog).toHaveTextContent('This can change the default route of the router.')
  expect(queuedOps()).toEqual([])
  await userEvent.click(within(dialog).getByRole('button', { name: 'Enable' }))
  expect(queuedOps()).toEqual([{ op: 'delete', path: ['interfaces', 'pppoe', 'pppoe2', 'disable'] }])
})

it('warns in red at the checkbox of the form as the button does', async () => {
  await open('Edit PPPoE connection pppoe0')
  expect(screen.queryByText(/The router has a default route through pppoe0\./)).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('checkbox', { name: 'Disabled' }))
  expect(screen.getByText(/The router has a default route through pppoe0\./)).toBeInTheDocument()
})
