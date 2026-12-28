import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, it } from 'vitest'
import { get } from '../../lib/queuedRows'
import { queueChanges, usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import { MORE_PAGES } from '../areaTabs'
import DummyPage from './DummyPage'
import LoopbackPage from './LoopbackPage'
import MorePage from './MorePage'
import TunnelsPage from './TunnelsPage'
import VtiPage from './VtiPage'

const CONFIG = {
  interfaces: {
    ethernet: { eth0: { address: '192.0.2.1/24' } },
    tunnel: {
      tun0: {
        encapsulation: 'gre',
        'source-address': '192.0.2.1',
        remote: '198.51.100.1',
        address: '10.0.0.1/30',
        description: 'Branch',
        parameters: { ip: { key: '••••••••' } },
      },
      tun1: { encapsulation: 'sit', 'source-address': '192.0.2.1', remote: '198.51.100.2', disable: {} },
    },
    vti: { vti0: { address: '10.1.0.1/30' }, vti1: {} },
    loopback: { lo: {} },
  },
  vpn: { ipsec: { 'site-to-site': { peer: { dc: { vti: { bind: 'vti0' } } } } } },
  protocols: { static: { route: { '10.9.0.0/16': { interface: { tun0: {} } } } } },
  netns: { name: { lab: {} } },
}

const live = (name: string, adminState: string, addresses: object[] = []) => ({
  name,
  mtu: 1476,
  operState: adminState === 'up' ? 'unknown' : 'down',
  adminState,
  addresses,
  rxBytes: 2048,
  txBytes: 1024,
})
const address = (address: string, prefixLen: number, scope = 'global') => ({ family: 'inet', address, prefixLen, scope })

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
/** The button waits until the page knows what uses the interface. */
async function clickDelete(target: string) {
  const button = screen.getByRole('button', { name: `Delete ${target}` })
  await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled', 'true'))
  await userEvent.click(button)
}
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const cell = (name: string) => screen.findByRole('cell', { name: new RegExp(`^${name}`) })
const row = async (name: string) => (await cell(name)).closest('tr')!

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [], droppedSecretPaths: [] })
  sessionStorage.clear()
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      const path = new URL(request.url).searchParams.get('path')
      return HttpResponse.json({ data: path ? (get(CONFIG, path.split('/')) ?? {}) : CONFIG })
    }),
    http.get('/api/interfaces', () =>
      HttpResponse.json({
        interfaces: [
          live('eth0', 'up', [address('192.0.2.1', 24)]),
          live('tun0', 'up', [address('10.0.0.1', 30), address('fe80::1', 64, 'link')]),
          live('tun1', 'down'),
          live('vti0', 'down'),
          live('vti1', 'down'),
          live('lo', 'up', [address('127.0.0.1', 8, 'host')]),
        ],
      }),
    ),
  )
})

it('lists the types of interfaces and how many there are', async () => {
  queueChanges([{ op: 'set', path: ['interfaces', 'dummy', 'dum0'] }], { kind: 'new', text: 'x' })
  renderWithProviders(<MorePage />)
  const rowOf = async (name: string) => (await screen.findByRole('link', { name })).closest('tr')!
  expect(await rowOf('Tunnels')).toHaveTextContent(/In use.*2 tunnels/)
  expect(await rowOf('VTI')).toHaveTextContent(/In use.*2 interfaces/)
  expect(await rowOf('Dummy')).toHaveTextContent(/Changed.*In use.*1 interface/)
  expect(await rowOf('Loopback')).toHaveTextContent('Not used')
  expect(screen.getAllByRole('link')).toHaveLength(MORE_PAGES.interfaces.length)
})

it('shows tunnels with their state, and says that they are not encrypted', async () => {
  renderWithProviders(<TunnelsPage />)
  await waitFor(async () => expect(await row('tun0')).toHaveTextContent('Up'))
  expect(await row('tun0')).toHaveTextContent(/GRE192\.0\.2\.1 → 198\.51\.100\.110\.0\.0\.1\/30.*2\.00 KB.*Branch/)
  expect(await row('tun1')).toHaveTextContent('Disabled')
  expect(await row('tun1')).not.toHaveTextContent(/Down/)
  expect(screen.getByText(/Nothing in these tunnels is encrypted/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'WireGuard' })).toHaveAttribute('href', '/interfaces/wireguard')
})

it('adds the tunnel of a broker', async () => {
  renderWithProviders(<TunnelsPage />)
  await cell('tun0')
  await click('Add tunnel')
  expect(field('Name')).toHaveValue('tun2')
  await click('Queue changes')
  expect(screen.getByText('Choose a kind.')).toBeInTheDocument()
  await userEvent.selectOptions(choice('Kind'), 'sit')
  expect(screen.getByText(/let protocol 41/)).toBeInTheDocument()
  expect(screen.getByText(/With a tunnel broker/)).toBeInTheDocument()
  expect(screen.queryByRole('combobox', { name: 'Only through interface' })).not.toBeInTheDocument()
  await fill(choice('Local address'), '192.0.2.1')
  await fill(field('Remote address'), '198.51.100.2')
  await userEvent.type(choice('Addresses'), '2001:db8::2/64{Enter}')
  // tun1 is disabled, but it still exists on the router.
  expect(screen.getByText('tun1 already connects the same two ends.')).toBeInTheDocument()
  await fill(field('Remote address'), '198.51.100.3')
  await click('Queue changes')
  const path = ['interfaces', 'tunnel', 'tun2']
  expect(queuedOps()).toEqual([
    { op: 'set', path: [...path, 'encapsulation'], value: 'sit' },
    { op: 'set', path: [...path, 'source-address'], value: '192.0.2.1' },
    { op: 'set', path: [...path, 'remote'], value: '198.51.100.3' },
    { op: 'set', path: [...path, 'address'], value: '2001:db8::2/64', additive: true },
  ])
})

it('changes a tunnel without sending the masked key', async () => {
  renderWithProviders(<TunnelsPage />)
  await cell('tun0')
  await click('Edit tunnel tun0')
  expect(screen.getByLabelText('Key')).toHaveAttribute('placeholder', 'Set, leave blank to keep')
  await click('Tunnel options')
  await userEvent.click(screen.getByRole('checkbox', { name: "Don't look for the largest packet size" }))
  await click('Queue changes')
  expect(field('Time to live (TTL)')).toHaveFocus()
  await fill(field('Time to live (TTL)'), '0')
  await userEvent.selectOptions(choice('Kind'), 'ipip')
  expect(screen.getByText('Not possible with IPIP. Remove it.')).toBeInTheDocument()
  await click('Remove Key')
  await click('Queue changes')
  const path = ['interfaces', 'tunnel', 'tun0']
  expect(queuedOps()).toEqual([
    { op: 'set', path: [...path, 'encapsulation'], value: 'ipip' },
    { op: 'delete', path: [...path, 'parameters', 'ip', 'key'] },
    { op: 'set', path: [...path, 'parameters', 'ip', 'ttl'], value: '0' },
    { op: 'set', path: [...path, 'parameters', 'ip', 'no-pmtu-discovery'] },
  ])
})

it('asks before a tunnel is deleted that a route needs', async () => {
  renderWithProviders(<TunnelsPage />)
  await cell('tun0')
  await clickDelete('tunnel tun0')
  const dialog = await screen.findByRole('dialog')
  expect(dialog).toHaveTextContent('Still used by Protocols: Static route 10.9.0.0/16.')
  await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))
  await click('Delete tunnel tun1')
  expect(queuedOps()).toEqual([
    { op: 'delete', path: ['interfaces', 'tunnel', 'tun0'] },
    { op: 'delete', path: ['interfaces', 'tunnel', 'tun1'] },
  ])
})

it('shows which peer uses a VTI', async () => {
  renderWithProviders(<VtiPage />)
  expect(await screen.findByRole('link', { name: 'dc' })).toHaveAttribute('href', '/vpn/ipsec-site-to-site/dc')
  expect(await row('vti1')).toHaveTextContent('nothing')
  await waitFor(async () => expect(await row('vti0')).toHaveTextContent('Down'))
  await clickDelete('VTI interface vti0')
  expect(await screen.findByRole('dialog')).toHaveTextContent('Still used by VPN: IPsec peer dc.')
})

it('adds a dummy interface, with a namespace that exists', async () => {
  renderWithProviders(<DummyPage />)
  await screen.findByText('No dummy interfaces yet.')
  await userEvent.click(screen.getAllByRole('button', { name: 'Add dummy interface' })[0])
  await fill(field('MAC address'), '02:00:00:00:00:01')
  await click('Network namespace')
  await fill(choice('Namespace'), 'other')
  expect(await screen.findByText('There is no namespace other.')).toBeInTheDocument()
  await fill(choice('Namespace'), 'lab')
  await click('Queue changes')
  expect(queuedOps()).toEqual([
    { op: 'set', path: ['interfaces', 'dummy', 'dum0', 'mac'], value: '02:00:00:00:00:01' },
    { op: 'set', path: ['interfaces', 'dummy', 'dum0', 'netns'], value: 'lab' },
  ])
})

it('changes the addresses of the loopback interface, which always exists', async () => {
  renderWithProviders(<LoopbackPage />)
  await waitFor(async () => expect(await row('lo')).toHaveTextContent('127.0.0.1/8 (automatic)'))
  expect(screen.queryByRole('button', { name: /^(Add|Delete)/ })).not.toBeInTheDocument()
  await click('Edit loopback interface lo')
  expect(screen.queryByRole('textbox', { name: 'MTU' })).not.toBeInTheDocument()
  expect(screen.queryByRole('checkbox', { name: 'Disabled' })).not.toBeInTheDocument()
  await userEvent.type(choice('Addresses'), '10.0.0.9/32{Enter}')
  await click('Queue changes')
  expect(queuedOps()).toEqual([
    { op: 'set', path: ['interfaces', 'loopback', 'lo', 'address'], value: '10.0.0.9/32', additive: true },
  ])
  expect(await row('lo')).toHaveTextContent(/Changed.*10\.0\.0\.9\/32/)
})

it('waits with the deletion until it knows what uses the interface', async () => {
  let answer = () => {}
  const waits = new Promise<void>((resolve) => (answer = resolve))
  server.use(
    http.get('/api/config/tree', async ({ request }) => {
      const path = new URL(request.url).searchParams.get('path')
      if (!path) await waits
      return HttpResponse.json({ data: path ? (get(CONFIG, path.split('/')) ?? {}) : CONFIG })
    }),
  )
  renderWithProviders(<TunnelsPage />)
  await cell('tun0')
  expect(screen.getByRole('button', { name: 'Delete tunnel tun0' })).toHaveAttribute('aria-disabled', 'true')
  answer()
  await clickDelete('tunnel tun0')
  expect(await screen.findByRole('dialog')).toHaveTextContent('Still used by')
})
