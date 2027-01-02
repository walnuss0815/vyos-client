import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import PendingChangesBar from '../../components/PendingChangesBar'
import { downloadTextFile } from '../../lib/downloadFile'
import { createKeyPair, publicKeyOf, type KeyPair } from '../../lib/wireguardKeys'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import WireguardPage from './WireguardPage'

vi.mock('../../lib/downloadFile', () => ({ downloadTextFile: vi.fn() }))

let router: KeyPair, phone: KeyPair, laptop: KeyPair, other: KeyPair
const WG0 = ['interfaces', 'wireguard', 'wg0']
const PEER = [...WG0, 'peer']

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const radio = (name: RegExp) => userEvent.click(screen.getByRole('radio', { name }))
const card = async (name = 'wg0') => within(await screen.findByRole('group', { name: `WireGuard interface ${name}` }))
const cells = (name: string) =>
  within(screen.getByRole('cell', { name: new RegExp(`^${name}`) }).closest('tr')!)
    .getAllByRole('cell')
    .slice(0, 5)
    .map((cell) => cell.textContent)

const loadStatus = (...interfaces: unknown[]) =>
  server.use(http.get('/api/interfaces/wireguard', () => HttpResponse.json({ interfaces })))

beforeEach(async () => {
  ;[router, phone, laptop, other] = await Promise.all([1, 2, 3, 4].map(createKeyPair))
  usePendingChangesStore.setState({ changes: [], droppedSecretPaths: [] })
  sessionStorage.clear()
  localStorage.clear()
  const interfaces = {
    wireguard: {
      wg0: {
        address: ['10.10.0.1/24', 'fd00::1/64'],
        description: 'Phones',
        port: '51820',
        'private-key': '••••••••',
        peer: {
          phone: { 'public-key': phone.publicKey, 'allowed-ips': '10.10.0.2/32', 'preshared-key': '••••••••' },
          laptop: { 'public-key': laptop.publicKey, 'allowed-ips': '10.10.0.3/32' },
          old: { 'public-key': 'old', 'allowed-ips': '10.10.0.9/32', disable: {} },
        },
      },
    },
  }
  const system = { 'host-name': 'gw', 'domain-name': 'example.com' }
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      const path = new URL(request.url).searchParams.get('path')
      return HttpResponse.json({ data: path === 'interfaces' ? interfaces : path === 'system' ? system : {} })
    }),
    http.get('/api/interfaces', () =>
      HttpResponse.json({
        interfaces: [
          {
            name: 'eth0',
            mtu: 1500,
            operState: 'up',
            adminState: 'up',
            addresses: [
              { family: 'inet', address: '192.168.1.1', prefixLen: 24, scope: 'global' },
              { family: 'inet', address: '203.0.113.5', prefixLen: 24, scope: 'global' },
            ],
          },
        ],
      }),
    ),
  )
  loadStatus({
    name: 'wg0',
    publicKey: router.publicKey,
    peers: [
      { publicKey: phone.publicKey, lastHandshakeSeconds: 65, received: '1.2 GiB', sent: '80 MiB' },
      { publicKey: laptop.publicKey },
    ],
  })
})
afterEach(() => vi.restoreAllMocks())

/** Opens the page and waits until the public key of the router is there. */
async function open(button?: string) {
  const view = renderWithProviders(
    <>
      <WireguardPage />
      <PendingChangesBar />
    </>,
  )
  await (await card()).findByText(router.publicKey)
  if (button) {
    await click(button)
    await screen.findByRole('dialog')
  }
  return view
}

it('shows the interfaces with the state of their peers', async () => {
  await open()
  expect((await card()).getByText(/10\.10\.0\.1\/24, fd00::1\/64 · port 51820/)).toBeInTheDocument()
  expect(cells('phone')).toEqual(['phone', '10.10.0.2/32', 'Connected', '1m 5s ago', '1.2 GiB received, 80 MiB sent'])
  expect(cells('laptop')).toEqual(['laptop', '10.10.0.3/32', 'Never connected', '', ''])
  expect(cells('old')).toEqual(['oldDisabled', '10.10.0.9/32', '', '', ''])
})

it('keeps the list when the state fails to load', async () => {
  server.use(http.get('/api/interfaces/wireguard', () => HttpResponse.json({ error: 'x' }, { status: 502 })))
  renderWithProviders(<WireguardPage />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load the state of the peers.')
  expect(cells('phone')[2]).toBe('')
})

describe('an interface', () => {
  it('is added with a new key, and suggests its name and port', async () => {
    await open('Add interface')
    expect(field('Name')).toHaveValue('wg1')
    expect(field('Port')).toHaveValue('51821')
    await click('Queue changes')
    expect(screen.getByText('Create a key, or enter one.')).toBeInTheDocument()

    await click('Create a new key')
    const publicKey = (await screen.findByText(/^[\w+/]{43}=$/, { selector: '[role=dialog] *' })).textContent
    await fill(choice('Addresses'), '10.20.0.1/24')
    await click('Queue changes')

    const ops = queuedOps()
    const key = ops.find(({ path }) => path.at(-1) === 'private-key')!.value!
    expect(await publicKeyOf(key)).toBe(publicKey)
    const path = (leaf: string) => ['interfaces', 'wireguard', 'wg1', leaf]
    expect(ops).toEqual([
      { op: 'set', path: path('address'), value: '10.20.0.1/24', additive: true },
      { op: 'set', path: path('port'), value: '51821' },
      { op: 'set', path: path('private-key'), value: key },
    ])
    // The router doesn't know it yet.
    expect(await (await card('wg1')).findByText(publicKey!)).toBeInTheDocument()
    expect(document.body.textContent).not.toContain(key)
    expect(sessionStorage.getItem('vyos-client-pending-changes')).not.toContain(key)
  })

  it('gets another key and other options', async () => {
    await open('Edit WireGuard interface wg0')
    expect(screen.getByLabelText('Private key', { exact: false, selector: 'input' })).toHaveValue('')
    await click('Create a new key')
    expect(await screen.findByText(/No peer can connect with the old key/)).toBeInTheDocument()
    await fill(field('MTU'), '1200')
    expect(screen.getByText(/IPv6 needs at least 1280/)).toBeInTheDocument()
    await fill(field('MTU'), '1400')
    await click('WireGuard options')
    await fill(field('Firewall mark'), '7')
    await click('Packet size of TCP (MSS)')
    await fill(choice('IPv4 MSS'), 'clamp-mss-to-pmtu')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...WG0, 'mtu'], value: '1400' },
      { op: 'set', path: [...WG0, 'ip', 'adjust-mss'], value: 'clamp-mss-to-pmtu' },
      { op: 'set', path: [...WG0, 'private-key'], value: expect.stringMatching(/=$/) },
      { op: 'set', path: [...WG0, 'fwmark'], value: '7' },
    ])
  })

  it.each([
    ['Name', 'tunnel', 'Use "wg" and a number, like wg0.'],
    ['Name', 'wg0', 'wg0 already exists. Enter another one.'],
    ['Port', '51820', 'wg0 already uses this port.'],
  ])('rejects the %s %s', async (label, value, error) => {
    await open('Add interface')
    await fill(field(label), value)
    expect(screen.getByText(error)).toBeInTheDocument()
  })

  it('says that a key is missing, which a reload drops from the queue', async () => {
    usePendingChangesStore.getState().add({ op: { op: 'set', path: ['interfaces', 'wireguard', 'wg5', 'port'], value: '1' }, label: '' })
    await open()
    expect(screen.getByText('wg5 needs a private key. Edit it to create one.')).toBeInTheDocument()
  })
})

describe('a new device', () => {
  it('gets a configuration, and its private key stays in the browser', async () => {
    const sent: string[] = []
    const record = async ({ request }: { request: Request }) => {
      sent.push(`${request.url} ${await request.clone().text()}`)
    }
    server.events.on('request:start', record)
    const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((kind) => vi.spyOn(console, kind))

    const { queryClient } = await open('Add peer to wg0')
    expect(screen.getByText('10.10.0.4/32')).toBeInTheDocument()
    expect(screen.getByText('fd00::2/128')).toBeInTheDocument()
    expect(choice('Address of this router')).toHaveValue('203.0.113.5')
    await fill(field('Name'), 'tablet')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Also use a preshared key' }))
    await click('Queue changes')

    const dialog = await screen.findByRole('dialog', { name: 'Configuration for tablet' })
    expect(within(dialog).getByRole('alert')).toHaveTextContent(/only works after you commit.*can't be shown again/)
    expect(within(dialog).getByRole('img', { name: 'QR code with the configuration for tablet' })).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    await click('Download file')
    const [fileName, config] = vi.mocked(downloadTextFile).mock.lastCall!
    expect(fileName).toBe('tablet.conf')
    const valueOf = (key: string) => new RegExp(`^${key} = (.+)$`, 'm').exec(config)?.[1]
    const privateKey = valueOf('PrivateKey')!
    expect(valueOf('Address')).toBe('10.10.0.4/32, fd00::2/128')
    expect(valueOf('AllowedIPs')).toBe('0.0.0.0/0, ::/0')
    expect(valueOf('Endpoint')).toBe('203.0.113.5:51820')
    expect(valueOf('PublicKey')).toBe(router.publicKey)

    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PEER, 'tablet', 'public-key'], value: await publicKeyOf(privateKey) },
      { op: 'set', path: [...PEER, 'tablet', 'preshared-key'], value: valueOf('PresharedKey') },
      { op: 'set', path: [...PEER, 'tablet', 'allowed-ips'], value: '10.10.0.4/32', additive: true },
      { op: 'set', path: [...PEER, 'tablet', 'allowed-ips'], value: 'fd00::2/128', additive: true },
    ])
    await click('Done')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await click('Commit')
    await waitFor(() => expect(queuedOps()).toEqual([]))

    server.events.removeListener('request:start', record)
    const cached = queryClient.getQueryCache().getAll().map(({ queryKey, state }) => [queryKey, state.data])
    const places = {
      requests: sent.join('\n'),
      storage: JSON.stringify([{ ...localStorage }, { ...sessionStorage }]),
      queue: JSON.stringify(usePendingChangesStore.getState()),
      cache: JSON.stringify(cached),
      log: JSON.stringify(logs.map((log) => log.mock.calls)),
      page: document.documentElement.outerHTML,
    }
    // The commit was recorded, so the check below means something.
    expect(places.requests).toContain(await publicKeyOf(privateKey))
    for (const [place, text] of Object.entries(places)) expect(text.includes(privateKey), place).toBe(false)
  })

  it('gets only some networks, DNS servers and a keepalive', async () => {
    await open('Add peer to wg0')
    await fill(field('Name'), 'tablet')
    await radio(/^Only these networks/)
    expect(screen.getByText('10.10.0.0/24')).toBeInTheDocument()
    await fill(choice('Networks'), '192.168.1.0/24')
    await fill(choice('DNS servers'), '10.10.0.1')
    await fill(field('Device keepalive (seconds)'), '25')
    await fill(choice('Address of this router'), 'gw.example.com')
    await click('Queue changes')
    await screen.findByRole('dialog', { name: 'Configuration for tablet' })
    await click('Download file')
    expect(vi.mocked(downloadTextFile).mock.lastCall![1]).toMatch(
      /DNS = 10\.10\.0\.1\n[^]*AllowedIPs = 10\.10\.0\.0\/24, fd00::\/64, 192\.168\.1\.0\/24\nEndpoint = gw\.example\.com:51820\nPersistentKeepalive = 25\n$/,
    )
  })

  it('uses the queued key of the router', async () => {
    const add = usePendingChangesStore.getState().add
    add({ op: { op: 'set', path: [...WG0, 'private-key'], value: other.privateKey }, label: '' })
    renderWithProviders(<WireguardPage />)
    await (await card()).findByText(other.publicKey)
    await click('Add peer to wg0')
    await screen.findByRole('dialog')
    await fill(field('Name'), 'tablet')
    await click('Queue changes')
    await screen.findByRole('dialog', { name: 'Configuration for tablet' })
    await click('Download file')
    expect(vi.mocked(downloadTextFile).mock.lastCall![1]).toContain(`PublicKey = ${other.publicKey}\n`)
  })

  it('needs a port of the router', async () => {
    usePendingChangesStore.getState().add({ op: { op: 'delete', path: [...WG0, 'port'] }, label: '' })
    await open('Add peer to wg0')
    await fill(field('Name'), 'tablet')
    await click('Queue changes')
    expect(screen.getByText(/Enter a port in the settings of wg0 first/)).toBeInTheDocument()
    expect(queuedOps()).toHaveLength(1)
  })

  it('needs a public key if the browser can not create one', async () => {
    vi.spyOn(crypto.subtle, 'generateKey').mockRejectedValue(new Error('NotSupportedError'))
    await open('Add peer to wg0')
    expect(screen.getByRole('radio', { name: /no key yet/ })).toBeDisabled()
    expect(screen.getByText(/This browser can't create keys, because/)).toBeInTheDocument()
    expect(field('Public key')).toBeInTheDocument()
  })
})

describe('a peer with a key of its own', () => {
  async function openKnown() {
    await open('Add peer to wg0')
    await radio(/I have the public key/)
  }

  it('is added with its networks and address', async () => {
    await openKnown()
    await fill(field('Name'), 'branch')
    await fill(field('Public key'), other.publicKey)
    await fill(choice('Allowed addresses'), '10.20.0.0/16')
    await click('Connect from this router')
    await fill(field('Address of the peer'), 'branch.example.com')
    await click('Queue changes')
    expect(screen.getByText('Enter a port.')).toBeInTheDocument()
    await fill(field('Port of the peer'), '51820')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PEER, 'branch', 'public-key'], value: other.publicKey },
      { op: 'set', path: [...PEER, 'branch', 'allowed-ips'], value: '10.20.0.0/16', additive: true },
      { op: 'set', path: [...PEER, 'branch', 'host-name'], value: 'branch.example.com' },
      { op: 'set', path: [...PEER, 'branch', 'port'], value: '51820' },
    ])
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('needs a key and addresses', async () => {
    await openKnown()
    await click('Queue changes')
    for (const error of ['Enter a name.', 'Enter the public key of the other side.', 'Enter an address or a network.']) {
      expect(screen.getByText(error)).toBeInTheDocument()
    }
    await fill(field('Public key'), router.publicKey)
    expect(screen.getByText(/This is the key of this router/)).toBeInTheDocument()
    await fill(field('Public key'), phone.publicKey)
    expect(screen.getByText('phone already has this key.')).toBeInTheDocument()
    await fill(field('Public key'), 'abc')
    expect(screen.getByText(/44 characters/)).toBeInTheDocument()
    await fill(field('Name'), 'my phone')
    expect(screen.getByText('Leave out the spaces.')).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
  })

  it('warns about an address that another active peer has', async () => {
    await openKnown()
    await fill(choice('Allowed addresses'), '10.10.0.2/32')
    await userEvent.tab()
    expect(await screen.findByText(/10\.10\.0\.2\/32 already belongs to phone\. Only one of the peers/)).toBeInTheDocument()
    await click('Remove 10.10.0.2/32')
    // A bigger network is normal, and a disabled peer gets no traffic.
    await fill(choice('Allowed addresses'), '10.10.0.0/24,10.10.0.9/32')
    await userEvent.tab()
    expect(screen.queryByText(/already belongs/)).not.toBeInTheDocument()
  })

  it('is changed and deleted', async () => {
    await open('Edit WireGuard peer phone of wg0')
    expect(field('Public key')).toHaveValue(phone.publicKey)
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
    await click('Remove Preshared key')
    await fill(field('Description'), 'Alice')
    await click('Queue changes')
    await click('Delete WireGuard peer laptop of wg0')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PEER, 'phone', 'description'], value: 'Alice' },
      { op: 'delete', path: [...PEER, 'phone', 'preshared-key'] },
      { op: 'delete', path: [...PEER, 'laptop'] },
    ])
  })
})

it('warns before the tunnel of the browser is changed', async () => {
  // jsdom's address is localhost.
  server.use(
    http.get('/api/interfaces', () =>
      HttpResponse.json({ interfaces: [{ name: 'wg0', addresses: [{ address: 'localhost', scope: 'global' }] }] }),
    ),
  )
  await open('Edit WireGuard peer phone of wg0')
  expect(screen.getByRole('alert')).toHaveTextContent('If this peer is your own device, you can lose access.')
  await click('Cancel')
  await click('Delete WireGuard interface wg0')
  expect(screen.getByRole('dialog')).toHaveTextContent('through wg0')
  expect(queuedOps()).toEqual([])
})

it('disables and enables a peer from its row', async () => {
  await open()
  await click('Disable WireGuard peer phone of wg0')
  await click('Enable WireGuard peer old of wg0')
  expect(queuedOps()).toEqual([
    { op: 'set', path: [...PEER, 'phone', 'disable'] },
    { op: 'delete', path: [...PEER, 'old', 'disable'] },
  ])
})

it('asks before the peer of the own tunnel is disabled', async () => {
  server.use(
    http.get('/api/interfaces', () =>
      HttpResponse.json({ interfaces: [{ name: 'wg0', addresses: [{ address: 'localhost', scope: 'global' }] }] }),
    ),
  )
  await open()
  await waitFor(() => expect(screen.getByRole('button', { name: 'Disable WireGuard peer phone of wg0' })).not.toHaveAttribute('aria-disabled', 'true'))
  await click('Disable WireGuard peer phone of wg0')
  expect(screen.getByRole('dialog')).toHaveTextContent('If this peer is your own device, you can lose access.')
  expect(queuedOps()).toEqual([])
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Disable' }))
  expect(queuedOps()).toEqual([{ op: 'set', path: [...PEER, 'phone', 'disable'] }])
})

it('has one yellow line in the drawer of a peer if it is not known which interface carries the connection', async () => {
  server.use(
    http.get('/api/access-addresses', () =>
      HttpResponse.json({ client: '203.0.113.9', clientRoute: '', clientGateways: [], gateways: [], incomplete: false }),
    ),
  )
  await open()
  await waitFor(() => expect(screen.getByRole('button', { name: 'Edit WireGuard peer phone of wg0' })).not.toHaveAttribute('aria-disabled', 'true'))
  await click('Edit WireGuard peer phone of wg0')
  expect(await screen.findByRole('note')).toHaveTextContent("can't tell which interface you are connected through")
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})
