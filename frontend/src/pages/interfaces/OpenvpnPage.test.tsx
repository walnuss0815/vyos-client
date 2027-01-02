import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { get } from '../../lib/queuedRows'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders, routerHas } from '../../test/testUtils'
import OpenvpnPage from './OpenvpnPage'

const CONFIG = {
  interfaces: {
    openvpn: {
      vtun0: {
        mode: 'server',
        description: 'Road warriors',
        'local-port': '1194',
        tls: { certificate: 'router', 'ca-certificate': 'office' },
        server: {
          subnet: '10.8.0.0/24',
          client: { alice: { ip: '10.8.0.9', subnet: '192.168.50.0/24' }, bob: { disable: {} } },
        },
      },
      vtun1: {
        mode: 'client',
        'remote-host': 'vpn.example.com',
        tls: { 'ca-certificate': 'office' },
        authentication: { username: '••••••••', password: '••••••••' },
      },
      vtun2: { mode: 'client', 'remote-host': '192.0.2.9', tls: { 'ca-certificate': 'office' } },
      vtun3: {
        mode: 'site-to-site',
        'local-port': '1200',
        'local-address': { '10.9.0.1': {} },
        'remote-address': '10.9.0.2',
        'shared-secret-key': 'old',
        encryption: { cipher: 'aes256' },
      },
      vtun4: { mode: 'server', disable: {}, server: { subnet: '10.7.0.0/24' }, tls: { certificate: 'router', 'ca-certificate': 'office' } },
    },
  },
  pki: {
    ca: { office: { certificate: 'x' }, root: { certificate: 'x' } },
    certificate: {
      router: { certificate: 'x', private: { key: '••••••••' } },
      locked: { certificate: 'x', private: { key: '••••••••', 'password-protected': {} } },
    },
    openvpn: { 'shared-secret': { old: { key: '••••••••' } } },
  },
}

const live = (name: string, operState: string) => ({
  name,
  mtu: 1500,
  operState,
  adminState: 'up',
  addresses: name === 'vtun3' ? [{ family: 'inet', address: '10.9.0.1', prefixLen: 32, scope: 'global' }] : [],
  rxBytes: 2048,
  txBytes: 1024,
})
const connection = (name: string, remoteAddress: string) => ({
  name,
  remoteAddress,
  address: '10.8.0.9',
  received: '2.2 KB',
  sent: '2.1 KB',
  connectedSince: '2026-12-28 23:57:04',
})

const VTUN = (name: string, ...rest: string[]) => ['interfaces', 'openvpn', name, ...rest]
const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const click = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }))
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const radio = (name: RegExp) => userEvent.click(screen.getByRole('radio', { name }))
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
        interfaces: [live('vtun0', 'unknown'), live('vtun1', 'up'), live('vtun2', 'down'), live('vtun3', 'unknown')],
      }),
    ),
    http.get('/api/interfaces/openvpn', () =>
      HttpResponse.json({
        servers: [{ name: 'vtun0', clients: [connection('alice', '192.0.2.7:1'), connection('carol', '192.0.2.8:2')] }],
      }),
    ),
  )
})

it('shows each interface with the state that VyOS knows', async () => {
  renderWithProviders(<OpenvpnPage />)
  await screen.findByText('Running')
  expect(await row('vtun0')).toHaveTextContent(/Running.*Server.*10\.8\.0\.0\/24 on UDP port 1194/)
  expect(await row('vtun1')).toHaveTextContent(/Connected.*Client.*to vpn\.example\.com/)
  expect(await row('vtun2')).toHaveTextContent('Not connected')
  expect(await row('vtun3')).toHaveTextContent(/Unknown.*Site-to-site.*on UDP port 120010\.9\.0\.1/)
  expect(await row('vtun4')).toHaveTextContent('Disabled')
  expect(await row('vtun4')).not.toHaveTextContent('running')
  expect(screen.getByRole('button', { name: /keepalive time, by default 10 minutes.*ping the other side/ })).toBeInTheDocument()
})

it('shows the clients of a server, also those without settings', async () => {
  renderWithProviders(<OpenvpnPage />)
  const clients = await screen.findByRole('region', { name: 'Clients of vtun0' })
  await within(clients).findByText('carol')
  const rows = within(clients).getAllByRole('row').slice(1).map((row) => row.textContent)
  expect(rows).toEqual([
    'aliceConnected10.8.0.9192.0.2.7:1since 2026-12-28 23:57:04↓ Received 2.2 KB ↑ Sent 2.1 KB192.168.50.0/24',
    'bobDisabledNot connected',
    'carolConnected10.8.0.9192.0.2.8:2since 2026-12-28 23:57:04↓ Received 2.2 KB ↑ Sent 2.1 KB',
  ])
  expect(within(clients).queryByRole('button', { name: /Delete .*carol/ })).not.toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Clients of vtun4' })).toHaveTextContent('No clients yet.')
})

it('says if the clients can not be loaded, and nothing about their state', async () => {
  server.use(http.get('/api/interfaces/openvpn', () => HttpResponse.json({ error: 'x' }, { status: 502 })))
  renderWithProviders(<OpenvpnPage />)
  expect(await screen.findByText('Failed to load the connected clients.')).toBeInTheDocument()
  expect(await row('alice')).not.toHaveTextContent(/onnected/)
})

it('adds a server and says what it needs', async () => {
  renderWithProviders(<OpenvpnPage />)
  await cell('vtun0')
  await click('Add OpenVPN interface')
  expect(field('Name')).toHaveValue('vtun5')
  await click('Queue changes')
  expect(screen.getByText('Choose a mode.')).toBeInTheDocument()
  await radio(/^Server/)
  expect(screen.getByRole('button', { name: /A server needs its own certificate.*Add them under PKI first/ })).toBeInTheDocument()
  expect(screen.getByText('vtun0 already uses this port.')).toBeInTheDocument()
  expect(screen.getByText('Enter a network.')).toBeInTheDocument()
  await fill(field('Port'), '1195')
  await userEvent.type(choice('Network for the clients'), '10.20.0.0/24{Enter}')
  await userEvent.selectOptions(choice('Certificate'), 'locked')
  expect(screen.getByText(/has a passphrase/)).toBeInTheDocument()
  await userEvent.selectOptions(choice('Certificate'), 'router')
  await userEvent.type(choice('CA certificates'), 'office{Enter}')
  await click('Add network')
  await fill(field('Network'), '192.168.1.0/24')
  await userEvent.selectOptions(choice('Traffic through the tunnel'), 'all')
  await click('Queue changes')
  expect(queuedOps()).toEqual([
    { op: 'set', path: VTUN('vtun5', 'mode'), value: 'server' },
    { op: 'set', path: VTUN('vtun5', 'local-port'), value: '1195' },
    { op: 'set', path: VTUN('vtun5', 'tls', 'certificate'), value: 'router' },
    { op: 'set', path: VTUN('vtun5', 'tls', 'ca-certificate'), value: 'office', additive: true },
    { op: 'set', path: VTUN('vtun5', 'server', 'subnet'), value: '10.20.0.0/24', additive: true },
    { op: 'set', path: VTUN('vtun5', 'replace-default-route') },
    { op: 'set', path: VTUN('vtun5', 'server', 'push-route', '192.168.1.0/24') },
  ])
  expect(await screen.findByRole('region', { name: 'Clients of vtun5' })).toBeInTheDocument()
})

it('warns that a server can change the default route, and never sends the masked login', async () => {
  renderWithProviders(<OpenvpnPage />)
  await cell('vtun1')
  await click('Edit OpenVPN interface vtun1')
  expect(screen.queryByText(/can change the default route/)).not.toBeInTheDocument()
  for (const label of ['User name', 'Password']) {
    expect(screen.getByLabelText(label)).toHaveValue('')
    expect(screen.getByLabelText(label)).toHaveAttribute('placeholder', 'Set, leave blank to keep')
  }
  await userEvent.type(choice('Server'), 'vpn2.example.com{Enter}')
  expect(screen.getByText(/can change the default route/)).toBeInTheDocument()
  await click('Queue changes')
  expect(queuedOps()).toEqual([
    { op: 'set', path: VTUN('vtun1', 'remote-host'), value: 'vpn2.example.com', additive: true },
  ])
})

it('replaces an old shared secret with certificates', async () => {
  renderWithProviders(<OpenvpnPage />)
  await cell('vtun3')
  await click('Edit OpenVPN interface vtun3')
  expect(screen.getByText(/no forward secrecy/)).toBeInTheDocument()
  await radio(/^Certificates/)
  await userEvent.selectOptions(choice('Certificate'), 'router')
  await userEvent.selectOptions(choice('Role'), 'active')
  await userEvent.type(choice('CA certificates'), 'office{Enter}')
  await click('Queue changes')
  expect(queuedOps()).toEqual([
    { op: 'set', path: VTUN('vtun3', 'tls', 'certificate'), value: 'router' },
    { op: 'set', path: VTUN('vtun3', 'tls', 'ca-certificate'), value: 'office', additive: true },
    { op: 'set', path: VTUN('vtun3', 'tls', 'role'), value: 'active' },
    { op: 'delete', path: VTUN('vtun3', 'shared-secret-key') },
    { op: 'set', path: VTUN('vtun3', 'encryption', 'data-ciphers-fallback'), value: 'aes256gcm' },
    { op: 'delete', path: VTUN('vtun3', 'encryption', 'cipher') },
  ])
})

it('warns that a change interrupts the clients only after a change', async () => {
  renderWithProviders(<OpenvpnPage />)
  await cell('vtun0')
  await click('Edit OpenVPN interface vtun0')
  expect(screen.queryByText(/interrupts all connected clients/)).not.toBeInTheDocument()
  await fill(field('Port'), '443')
  expect(screen.getByText(/This change interrupts all connected clients/)).toBeInTheDocument()
  await fill(field('Port'), '1194')
  expect(screen.queryByText(/interrupts all connected clients/)).not.toBeInTheDocument()
})

it('only offers what VyOS can do without a MAC address', async () => {
  renderWithProviders(<OpenvpnPage />)
  await cell('vtun0')
  await click('Edit OpenVPN interface vtun0')
  await click('IPv6 options')
  expect(screen.queryByRole('checkbox', { name: 'No link-local address' })).not.toBeInTheDocument()
  await click('Bridge')
  await userEvent.selectOptions(choice('Device type'), 'tap')
  expect(screen.getByRole('checkbox', { name: 'No link-local address' })).toBeInTheDocument()
})

it('can still be changed if the certificates can not be loaded', async () => {
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      const path = new URL(request.url).searchParams.get('path')
      if (path === 'pki') return HttpResponse.json({ error: 'x' }, { status: 502 })
      return HttpResponse.json({ data: path ? (get(CONFIG, path.split('/')) ?? {}) : CONFIG })
    }),
  )
  renderWithProviders(<OpenvpnPage />)
  await cell('vtun0')
  await click('Edit OpenVPN interface vtun0')
  await fill(field('Port'), '443')
  await click('Queue changes')
  expect(queuedOps()).toEqual([{ op: 'set', path: VTUN('vtun0', 'local-port'), value: '443' }])
})

it('says what another mode removes', async () => {
  renderWithProviders(<OpenvpnPage />)
  await cell('vtun0')
  await click('Edit OpenVPN interface vtun0')
  await radio(/^Client/)
  expect(screen.getByText(/the settings of each client/)).toBeInTheDocument()
  expect(screen.queryByRole('textbox', { name: 'Port' })).not.toBeInTheDocument()
})

it('warns about raw options in a closed group', async () => {
  renderWithProviders(<OpenvpnPage />)
  await cell('vtun2')
  await click('Edit OpenVPN interface vtun2')
  expect(screen.queryByText(/some run programs/)).not.toBeInTheDocument()
  await click('Raw OpenVPN options')
  expect(screen.getByText(/some run programs/)).toBeInTheDocument()
  // In every mode, and the text about pushed routes is with the sign-in.
  expect(screen.getByRole('button', { name: /Don't enter passwords/ })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /The server can send routes to this router.*route-nopull ignores them/ })).toBeInTheDocument()
  await userEvent.type(choice('Options'), 'pull-filter ignore "a, b"{Enter}')
  await click('Queue changes')
  expect(queuedOps()).toEqual([
    { op: 'set', path: VTUN('vtun2', 'openvpn-option'), value: 'pull-filter ignore "a, b"', additive: true },
  ])
})

it('adds settings for a connected client, changes and deletes others', async () => {
  server.use(http.get('/api/system/info', () => HttpResponse.json({ hostname: 'r1', version: '2026.11' })))
  renderWithProviders(<OpenvpnPage />)
  await screen.findByText('carol')
  await click('Edit OpenVPN client carol of vtun0')
  expect(field('Name')).toHaveValue('carol')
  await fill(field('Fixed address'), '10.8.0.20')
  await userEvent.type(choice('Networks behind the client'), '192.168.60.0/24{Enter}')
  expect(screen.getByRole('link', { name: 'static route' })).toHaveAttribute('href', '/protocols/static')
  await click('Queue changes')
  await click('Edit OpenVPN client alice of vtun0')
  await fill(field('Fixed address'), '')
  await click('Queue changes')
  await click('Delete OpenVPN client bob of vtun0')
  const path = VTUN('vtun0', 'server', 'client')
  expect(queuedOps()).toEqual([
    { op: 'set', path: [...path, 'carol', 'ip'], value: '10.8.0.20', additive: true },
    { op: 'set', path: [...path, 'carol', 'subnet'], value: '192.168.60.0/24', additive: true },
    { op: 'delete', path: [...path, 'alice', 'ip'], value: '10.8.0.9' },
    { op: 'delete', path: [...path, 'bob'] },
  ])
})

it('does without the options that the router lacks', async () => {
  const options = ['mode', 'vrf', 'protocol', 'tls certificate', 'shared-secret-key', 'encryption cipher', 'keep-alive interval']
  routerHas(options.map((option) => `interfaces openvpn * ${option}`))
  renderWithProviders(<OpenvpnPage />)
  await cell('vtun3')
  await click('Edit OpenVPN interface vtun3')
  // A new way to sign in brings a cipher on versions that need it.
  await radio(/^Certificates/)
  expect(screen.queryByLabelText('Cipher')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('MTU')).not.toBeInTheDocument()
  expect(choice('VRF')).toBeInTheDocument()
  await click('Connection')
  expect(field('Keepalive (seconds)')).toBeInTheDocument()
  expect(screen.queryByLabelText('IP version')).not.toBeInTheDocument()
  await userEvent.selectOptions(choice('Certificate'), 'router')
  await click('Queue changes')
  expect(queuedOps().filter(({ op, path }) => op === 'set' && path.includes('encryption'))).toEqual([])
  expect(queuedOps()).toContainEqual({ op: 'set', path: VTUN('vtun3', 'tls', 'certificate'), value: 'router' })
})

it.each([
  ['2026.03', 0],
  ['2026.11', 1],
])('offers the ciphers that VyOS %s accepts', async (version, count) => {
  server.use(http.get('/api/system/info', () => HttpResponse.json({ hostname: 'r1', version })))
  renderWithProviders(<OpenvpnPage />)
  await cell('vtun0')
  await click('Edit OpenVPN interface vtun0')
  await click('Ciphers')
  await userEvent.type(choice('Allowed ciphers'), 'a')
  expect(await screen.findByRole('option', { name: 'aes256gcm' })).toBeInTheDocument()
  expect(screen.queryAllByRole('option', { name: 'chacha20poly1305' })).toHaveLength(count)
})

describe('a chosen CA that a CA above it signed', () => {
  const note = /which is not chosen/
  const expiry = (cas: object[]) => server.use(http.get('/api/pki/expiry', () => HttpResponse.json({ certificates: [], cas })))

  it.each(['vtun0', 'vtun1'])('is noted on %s until that CA is chosen too', async (name) => {
    expiry([{ name: 'office', issuedBy: ['root'] }, { name: 'root' }])
    renderWithProviders(<OpenvpnPage />)
    await cell(name)
    await click(`Edit OpenVPN interface ${name}`)
    expect(await screen.findByText(note)).toHaveTextContent('signed by root, which is not chosen')
    await userEvent.type(choice('CA certificates'), 'root{Enter}')
    expect(screen.queryByText(note)).not.toBeInTheDocument()
  })

  it('is not noted for a CA that is not below another, or only queued', async () => {
    expiry([{ name: 'office' }])
    renderWithProviders(<OpenvpnPage />)
    await cell('vtun1')
    await click('Edit OpenVPN interface vtun1')
    await screen.findByRole('combobox', { name: 'CA certificates' })
    expect(screen.queryByText(note)).not.toBeInTheDocument()
  })
})

const CLIENT = (...rest: string[]) => VTUN('vtun0', 'server', 'client', ...rest)
const openRow = async (button: string) => {
  renderWithProviders(<OpenvpnPage />)
  await cell('vtun0')
  return screen.findByRole('button', { name: button })
}
const confirm = (action: string) => userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: action }))

it('disables and enables the settings of a client from its row', async () => {
  server.use(http.get('/api/system/info', () => HttpResponse.json({ hostname: 'r1', version: '2026.11' })))
  await openRow('Disable OpenVPN client alice of vtun0')
  await click('Disable OpenVPN client alice of vtun0')
  await click('Enable OpenVPN client bob of vtun0')
  expect(queuedOps()).toEqual([
    { op: 'set', path: CLIENT('alice', 'disable') },
    { op: 'delete', path: CLIENT('bob', 'disable') },
  ])
})

it.each([
  ['Disable OpenVPN client alice of vtun0', 'Disable'],
  ['Enable OpenVPN client bob of vtun0', 'Enable'],
])('asks before "%s" where that restarts the server for all clients', async (button, action) => {
  server.use(http.get('/api/system/info', () => HttpResponse.json({ hostname: 'r1', version: '2026.03' })))
  await openRow(button)
  await click(button)
  expect(screen.getByRole('dialog')).toHaveTextContent('interrupts all connected clients of this server')
  expect(queuedOps()).toEqual([])
  await confirm(action)
  expect(queuedOps()).toHaveLength(1)
})

it('asks before the settings of a client are deleted where that restarts the server', async () => {
  server.use(http.get('/api/system/info', () => HttpResponse.json({ hostname: 'r1', version: '2026.03' })))
  await openRow('Delete OpenVPN client bob of vtun0')
  await click('Delete OpenVPN client bob of vtun0')
  expect(screen.getByRole('dialog')).toHaveTextContent('interrupts all connected clients of this server')
  expect(queuedOps()).toEqual([])
  await confirm('Delete')
  expect(queuedOps()).toEqual([{ op: 'delete', path: CLIENT('bob') }])
})

it('does not ask to enable a client again that was only disabled in the queue', async () => {
  server.use(http.get('/api/system/info', () => HttpResponse.json({ hostname: 'r1', version: '2026.03' })))
  await openRow('Disable OpenVPN client alice of vtun0')
  await click('Disable OpenVPN client alice of vtun0')
  await confirm('Disable')
  await click('Enable OpenVPN client alice of vtun0')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(queuedOps()).toEqual([
    { op: 'set', path: CLIENT('alice', 'disable') },
    { op: 'delete', path: CLIENT('alice', 'disable') },
  ])
})

it('warns in the drawer of a client where its settings interrupt all clients', async () => {
  server.use(http.get('/api/system/info', () => HttpResponse.json({ hostname: 'r1', version: '2026.03' })))
  await openRow('Edit OpenVPN client alice of vtun0')
  await click('Edit OpenVPN client alice of vtun0')
  expect(await screen.findByText(/interrupts all connected clients of this server/)).toBeInTheDocument()
})

it('asks before the own client is disabled, and before an interface that accepts routes is enabled', async () => {
  const config = structuredClone(CONFIG)
  Object.assign(config.interfaces.openvpn.vtun2, { disable: {} })
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      const path = new URL(request.url).searchParams.get('path')
      return HttpResponse.json({ data: path ? (get(config, path.split('/')) ?? {}) : config })
    }),
    // jsdom's address is localhost.
    http.get('/api/interfaces', () =>
      HttpResponse.json({ interfaces: [{ ...live('vtun0', 'unknown'), addresses: [{ address: 'localhost', scope: 'global' }] }] }),
    ),
  )
  renderWithProviders(<OpenvpnPage />)
  await cell('vtun0')
  const disable = await screen.findByRole('button', { name: 'Disable OpenVPN client alice of vtun0' })
  await waitFor(() => expect(disable).not.toHaveAttribute('aria-disabled', 'true'))
  await userEvent.click(disable)
  expect(screen.getByRole('dialog')).toHaveTextContent('If this client is your own device, you can lose access.')
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))

  await click('Enable OpenVPN interface vtun2')
  expect(screen.getByRole('dialog')).toHaveTextContent('This can change the default route of the router.')
  expect(queuedOps()).toEqual([])
  await confirm('Enable')
  expect(queuedOps()).toEqual([{ op: 'delete', path: VTUN('vtun2', 'disable') }])
})

it.each([
  ['outside of a bridge', false],
  ['in a bridge', true],
])('needs a network for the clients only outside of a bridge: %s', async (_, inBridge) => {
  const config = structuredClone(CONFIG)
  if (inBridge) Object.assign(config.interfaces, { bridge: { br0: { member: { interface: { vtun0: {} } } } } })
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      const path = new URL(request.url).searchParams.get('path')
      return HttpResponse.json({ data: path ? (get(config, path.split('/')) ?? {}) : config })
    }),
  )
  renderWithProviders(<OpenvpnPage />)
  await cell('vtun0')
  await click('Edit OpenVPN interface vtun0')
  // The star is in the label.
  const label = screen.getByText(/^Network for the clients/).closest('label')!
  expect(label.textContent?.includes('*')).toBe(!inBridge)
})

it('has one yellow line in the drawer of a client if it is not known which interface carries the connection', async () => {
  server.use(
    http.get('/api/system/info', () => HttpResponse.json({ hostname: 'r1', version: '2026.11' })),
    http.get('/api/access-addresses', () =>
      HttpResponse.json({ client: '203.0.113.9', clientRoute: '', clientGateways: [], gateways: [], incomplete: false }),
    ),
  )
  await openRow('Edit OpenVPN client alice of vtun0')
  await click('Edit OpenVPN client alice of vtun0')
  expect(await screen.findByRole('note')).toHaveTextContent("can't tell which interface you are connected through")
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})
