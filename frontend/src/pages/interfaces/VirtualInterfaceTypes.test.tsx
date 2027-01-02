import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { get } from '../../lib/queuedRows'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders, routerHas } from '../../test/testUtils'
import GenevePage from './GenevePage'
import InputPage from './InputPage'
import L2tpv3Page from './L2tpv3Page'
import MacsecPage from './MacsecPage'
import PseudoEthernetPage from './PseudoEthernetPage'
import VirtualEthernetPage from './VirtualEthernetPage'
import VxlanPage from './VxlanPage'

const MASK = '••••••••'
const CONFIG = {
  interfaces: {
    ethernet: { eth1: { redirect: 'ifb0', vif: { '7': { redirect: 'ifb1' } } } },
    bridge: { br0: { member: { interface: { vxlan0: {} } } } },
    vxlan: { vxlan0: { vni: '100', remote: ['192.0.2.1', '192.0.2.2'], description: 'Sites' } },
    geneve: { gnv0: { vni: '5', remote: '192.0.2.5' } },
    l2tpv3: {
      l2tpeth0: {
        'source-address': '192.0.2.9',
        remote: '192.0.2.8',
        'tunnel-id': '1',
        'peer-tunnel-id': '2',
        'session-id': '10',
        'peer-session-id': '20',
      },
    },
    macsec: {
      macsec0: {
        'source-interface': 'eth1',
        address: '10.0.0.1/30',
        security: { cipher: 'gcm-aes-128', encrypt: {}, mka: { cak: MASK, ckn: '01' } },
      },
    },
    'pseudo-ethernet': { peth0: { 'source-interface': 'eth2', address: '192.0.2.20/24', vif: { '30': {} } } },
    'virtual-ethernet': {
      veth0: { 'peer-name': 'veth1', address: '10.0.1.1/30' },
      veth1: { 'peer-name': 'veth0', netns: 'lab' },
    },
    input: { ifb0: { description: 'Downloads' }, ifb1: { disable: {} } },
  },
  qos: { interface: { ifb0: { egress: 'WAN-IN' } }, policy: { cake: { 'WAN-IN': {} } } },
  netns: { name: { lab: { description: 'Tests' } } },
}

const live = (name: string, operState: string, mtu = 1500) => ({ name, mtu, operState, adminState: 'up', addresses: [] })
const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const click = (name: string) => userEvent.click(screen.getAllByRole('button', { name })[0])
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const check = (name: string) => userEvent.click(screen.getByRole('checkbox', { name }))
const row = async (name: string) => (await screen.findByRole('cell', { name: new RegExp(`^${name}`) })).closest('tr')!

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
          live('eth1', 'up'),
          live('eth2', 'up'),
          live('vxlan0', 'unknown'),
          live('gnv0', 'unknown'),
          live('l2tpeth0', 'unknown'),
          live('macsec0', 'down', 1460),
          live('ifb0', 'unknown'),
        ],
      }),
    ),
  )
})

describe('VXLAN', () => {
  const path = ['interfaces', 'vxlan', 'vxlan1']

  it('lists them, and says that nothing is encrypted', async () => {
    renderWithProviders(<VxlanPage />)
    await waitFor(async () => expect(await row('vxlan0')).toHaveTextContent(/Up.*100.*192\.0\.2\.1, 192\.0\.2\.2.*Sites/))
    expect(screen.getByText(/Nothing in these tunnels is encrypted/)).toBeInTheDocument()
  })

  it('adds one whose packets fit into those of its interface', async () => {
    renderWithProviders(<VxlanPage />)
    await row('vxlan0')
    await click('Add VXLAN interface')
    await click('Queue changes')
    expect(screen.getByText('Enter a number.')).toBeInTheDocument()
    await fill(field('Network number (VNI)'), '100')
    expect(screen.getByText(/vxlan0 already has this number/)).toBeInTheDocument()
    await fill(field('Network number (VNI)'), '200')
    await fill(choice('Only through interface'), 'eth1')
    expect(await screen.findByText(/^Enter at most 1450/)).toBeInTheDocument()
    await fill(field('MTU'), '1450')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...path, 'vni'], value: '200' },
      { op: 'set', path: [...path, 'source-interface'], value: 'eth1' },
      { op: 'set', path: [...path, 'mtu'], value: '1450' },
    ])
  })

  it('adds one for EVPN with VLANs, which needs a bridge', async () => {
    renderWithProviders(<VxlanPage />)
    await row('vxlan0')
    await click('Add VXLAN interface')
    await fill(choice('Local address'), '192.0.2.9')
    await click('VLANs and EVPN')
    await check('The routing protocol chooses the network')
    await click('Add VLAN')
    await fill(field('VLAN'), '10-20')
    await fill(screen.getAllByRole('textbox', { name: 'Network number (VNI)' })[1], '10010-10019')
    expect(screen.getByText('Enter as many numbers as there are VLANs.')).toBeInTheDocument()
    await fill(screen.getAllByRole('textbox', { name: 'Network number (VNI)' })[1], '10010-10020')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...path, 'source-address'], value: '192.0.2.9' },
      { op: 'set', path: [...path, 'parameters', 'external'] },
      { op: 'set', path: [...path, 'vlan-to-vni', '10-20', 'vni'], value: '10010-10020' },
    ])
    expect(screen.getByRole('alert')).toHaveTextContent(/vxlan1 has VLANs.*Add it to a bridge.*With several VXLAN interfaces/)
  })
})

it('changes a GENEVE interface', async () => {
  renderWithProviders(<GenevePage />)
  await row('gnv0')
  await click('Edit GENEVE interface gnv0')
  await click('Packets on the way')
  await fill(field('Flow label'), '0x1')
  expect(screen.getByText('Only possible between IPv6 addresses.')).toBeInTheDocument()
  await fill(field('Flow label'), '')
  await fill(field('UDP port'), '6082')
  await check('Only carry IP packets')
  await click('Queue changes')
  const path = ['interfaces', 'geneve', 'gnv0']
  expect(queuedOps()).toEqual([
    { op: 'set', path: [...path, 'port'], value: '6082' },
    { op: 'set', path: [...path, 'parameters', 'ip', 'innerproto'] },
  ])
})

it('adds an L2TPv3 interface with another port than the first', async () => {
  renderWithProviders(<L2tpv3Page />)
  expect(await row('l2tpeth0')).toHaveTextContent(/192\.0\.2\.9 → 192\.0\.2\.8.*1 \/ 10/)
  await click('Add L2TPv3 interface')
  await fill(choice('Local address'), '192.0.2.9')
  await fill(field('Remote address'), '192.0.2.7')
  await fill(field('Own tunnel ID'), '3')
  await fill(field('Tunnel ID of the other side'), '4')
  await fill(field('Own session ID'), '30')
  await fill(field('Session ID of the other side'), '40')
  expect(screen.getByText('l2tpeth0 already uses this port. Choose another one.')).toBeInTheDocument()
  await userEvent.selectOptions(choice('Packets on the way'), 'ip')
  expect(screen.queryByRole('textbox', { name: 'Own UDP port' })).not.toBeInTheDocument()
  await click('Queue changes')
  expect(queuedOps().map(({ path, value }) => `${path.slice(2).join(' ')} ${value}`)).toEqual([
    'l2tpeth1 source-address 192.0.2.9',
    'l2tpeth1 remote 192.0.2.7',
    'l2tpeth1 tunnel-id 3',
    'l2tpeth1 peer-tunnel-id 4',
    'l2tpeth1 session-id 30',
    'l2tpeth1 peer-session-id 40',
    'l2tpeth1 encapsulation ip',
  ])
})

describe('MACsec', () => {
  const security = ['interfaces', 'macsec', 'macsec0', 'security']

  it('shows that no other device has the same key', async () => {
    renderWithProviders(<MacsecPage />)
    await waitFor(async () => expect(await row('macsec0')).toHaveTextContent(/Down.*eth1.*Encrypted, MKA.*10\.0\.0\.1\/30/))
  })

  it('changes the cipher only with a new key, and never sends the mask', async () => {
    renderWithProviders(<MacsecPage />)
    await row('macsec0')
    await click('Edit MACsec interface macsec0')
    expect(document.body).not.toHaveTextContent(MASK)
    await userEvent.selectOptions(choice('Cipher'), 'gcm-aes-256')
    expect(screen.getByText('Enter a new key. This cipher needs 64 digits.')).toBeInTheDocument()
    const key = '0a'.repeat(32)
    await fill(screen.getByLabelText(/^Key \(CAK\)/), key)
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...security, 'cipher'], value: 'gcm-aes-256' },
      { op: 'set', path: [...security, 'mka', 'cak'], value: key },
    ])
    expect(sessionStorage.getItem('vyos-client-pending-changes')).not.toContain(key)
    expect(document.body).not.toHaveTextContent(key)
  })

  it('generates a key for the cipher and a name for it', async () => {
    renderWithProviders(<MacsecPage />)
    await row('macsec0')
    await click('Add MACsec interface')
    await fill(choice('Interface'), 'eth3')
    const key = () => screen.getByLabelText<HTMLInputElement>(/^Key \(CAK\)/)
    await click('Generate Key (CAK)')
    expect(key().value).toMatch(/^[\da-f]{64}$/)
    expect(screen.getByRole('status')).toHaveTextContent(key().value)
    await userEvent.selectOptions(choice('Cipher'), 'gcm-aes-128')
    await click('Generate Key (CAK)')
    await click('Replace Key (CAK)')
    expect(key().value).toMatch(/^[\da-f]{32}$/)
    const cak = key().value
    await click('Generate Key name (CKN)')
    const ckn = (field('Key name (CKN)') as HTMLInputElement).value
    expect(ckn).toMatch(/^[\da-f]{64}$/)
    await click('Generate Key name (CKN)')
    expect(field('Key name (CKN)')).toHaveValue(ckn)
    await click('Queue changes')
    const mka = ['interfaces', 'macsec', 'macsec1', 'security', 'mka']
    expect(queuedOps()).toContainEqual({ op: 'set', path: [...mka, 'cak'], value: cak })
    expect(queuedOps()).toContainEqual({ op: 'set', path: [...mka, 'ckn'], value: ckn })
    expect(sessionStorage.getItem('vyos-client-pending-changes')).not.toContain(cak)
  })

  it('still shows the generated key after another choice and back', async () => {
    renderWithProviders(<MacsecPage />)
    await row('macsec0')
    await click('Add MACsec interface')
    await click('Generate Key (CAK)')
    const key = screen.getByLabelText<HTMLInputElement>(/^Key \(CAK\)/).value
    await userEvent.selectOptions(choice('Keys'), 'static')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    await userEvent.selectOptions(choice('Keys'), '')
    expect(screen.getByLabelText(/^Key \(CAK\)/)).toHaveValue(key)
    expect(screen.getByRole('status')).toHaveTextContent(key)
    expect(screen.getByRole('button', { name: 'Copy Key (CAK)' })).toBeInTheDocument()
  })

  it('doesn’t replace the key on the router without a second click', async () => {
    renderWithProviders(<MacsecPage />)
    await row('macsec0')
    await click('Edit MACsec interface macsec0')
    await click('Generate Key (CAK)')
    await click('Generate Key name (CKN)')
    expect(screen.getByLabelText(/^Key \(CAK\)/)).toHaveValue('')
    expect(field('Key name (CKN)')).toHaveValue('01')
  })

  it('switches to fixed keys', async () => {
    renderWithProviders(<MacsecPage />)
    await row('macsec0')
    await click('Edit MACsec interface macsec0')
    await userEvent.selectOptions(choice('Keys'), 'static')
    await click('Queue changes')
    expect(screen.getByText('Add at least one device.')).toBeInTheDocument()
    await fill(screen.getByLabelText(/^Own key/), 'ab'.repeat(16))
    await click('Add device')
    const device = within(screen.getByRole('group', { name: 'device 1' }))
    await fill(device.getByRole('textbox', { name: 'Name' }), 'switch')
    await fill(device.getByRole('textbox', { name: 'MAC address' }), '02:00:00:00:00:01')
    await fill(device.getByLabelText(/^Its key/), 'cd'.repeat(16))
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: [...security, 'mka'] },
      { op: 'set', path: [...security, 'static', 'key'], value: 'ab'.repeat(16) },
      { op: 'set', path: [...security, 'static', 'peer', 'switch', 'mac'], value: '02:00:00:00:00:01' },
      { op: 'set', path: [...security, 'static', 'peer', 'switch', 'key'], value: 'cd'.repeat(16) },
    ])
  })

  it('starts encrypted, and says what happens without', async () => {
    renderWithProviders(<MacsecPage />)
    await row('macsec0')
    await click('Add MACsec interface')
    await fill(choice('Interface'), 'eth1')
    expect(screen.getByText('macsec0 already uses eth1.')).toBeInTheDocument()
    await check('Encrypt')
    expect(screen.getByRole('alert')).toHaveTextContent(/nothing gets through/)
  })
})

describe('pseudo-Ethernet', () => {
  it('says that another card is only used after a restart', async () => {
    renderWithProviders(<PseudoEthernetPage />)
    expect(await screen.findByText(/192\.0\.2\.20\/24 · on eth2/)).toBeInTheDocument()
    await click('Edit pseudo-Ethernet interface peth0')
    await fill(choice('Interface'), 'eth1')
    expect(screen.getByText('macsec0 already uses eth1.')).toBeInTheDocument()
    await fill(choice('Interface'), 'eth3')
    expect(screen.getByRole('alert')).toHaveTextContent(/only uses it after the router was restarted/)
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: ['interfaces', 'pseudo-ethernet', 'peth0', 'source-interface'], value: 'eth3' },
    ])
  })

  it('says that a removed MTU stays until a restart', async () => {
    const config = structuredClone(CONFIG)
    Object.assign(config.interfaces['pseudo-ethernet'].peth0, { mtu: '1400' })
    server.use(
      http.get('/api/config/tree', ({ request }) => {
        const path = new URL(request.url).searchParams.get('path')
        return HttpResponse.json({ data: path ? (get(config, path.split('/')) ?? {}) : config })
      }),
    )
    renderWithProviders(<PseudoEthernetPage />)
    await screen.findByText(/on eth2/)
    await click('Edit pseudo-Ethernet interface peth0')
    expect(screen.queryByText(/the size stays until the router restarts/)).not.toBeInTheDocument()
    await fill(field('MTU'), '')
    expect(screen.getByText(/the size stays until the router restarts/)).toBeInTheDocument()
  })

  it('has VLANs', async () => {
    renderWithProviders(<PseudoEthernetPage />)
    await screen.findByText(/on eth2/)
    await click('Add VLAN to peth0')
    await fill(field('VLAN ID'), '31')
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'set', path: ['interfaces', 'pseudo-ethernet', 'peth0', 'vif', '31'] }])
  })
})

describe('virtual Ethernet', () => {
  const path = (name: string) => ['interfaces', 'virtual-ethernet', name]

  it('adds both ends of a cable at once', async () => {
    renderWithProviders(<VirtualEthernetPage />)
    expect(await screen.findByText('10.0.1.1/30 · connected to veth1')).toBeInTheDocument()
    await click('Add virtual Ethernet interface')
    expect(field('Name')).toHaveValue('veth2')
    await fill(choice('Other end'), 'veth1')
    expect(screen.getByText('veth1 is already connected to veth0.')).toBeInTheDocument()
    await fill(choice('Other end'), 'veth3')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...path('veth2'), 'peer-name'], value: 'veth3' },
      { op: 'set', path: [...path('veth3'), 'peer-name'], value: 'veth2' },
    ])
    expect(screen.getByText('No addresses · connected to veth2')).toBeInTheDocument()
  })

  it('says that the other end has to go too', async () => {
    renderWithProviders(<VirtualEthernetPage />)
    await screen.findByText(/connected to veth1/)
    await waitFor(async () => {
      if (!screen.queryByRole('dialog')) await click('Delete virtual Ethernet interface veth0')
      expect(screen.getByRole('dialog')).toHaveTextContent('Still used by Interfaces: Virtual Ethernet interface veth1.')
    })
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }))
    expect(screen.getByRole('alert')).toHaveTextContent('veth1 is still connected to veth0. Delete veth1 too')
    await click('Delete virtual Ethernet interface veth1')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('does not offer to take an end out of its namespace', async () => {
    renderWithProviders(<VirtualEthernetPage />)
    await screen.findByText(/connected to veth1/)
    await click('Edit virtual Ethernet interface veth1')
    await fill(choice('Namespace'), '')
    expect(await screen.findByText(/VyOS can't take veth1 out of lab again/)).toBeInTheDocument()
  })

  it('adds network namespaces', async () => {
    renderWithProviders(<VirtualEthernetPage />)
    const section = within(await screen.findByRole('region', { name: 'Network namespaces' }))
    expect(await section.findByRole('cell', { name: 'Tests' })).toBeInTheDocument()
    await click('Delete network namespace lab')
    expect(screen.getByRole('dialog')).toHaveTextContent('Still used by veth1.')
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))
    await click('Add network namespace')
    await fill(field('Name'), 'a b')
    expect(screen.getByText(/Use only letters/)).toBeInTheDocument()
    await fill(field('Name'), 'test')
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'set', path: ['netns', 'name', 'test'] }])
  })
})

it('shows where the traffic of an input interface comes from, and its policy', async () => {
  renderWithProviders(<InputPage />)
  await waitFor(async () => expect(await row('ifb0')).toHaveTextContent(/Up.*eth1.*WAN-IN.*Downloads/))
  expect(await row('ifb1')).toHaveTextContent(/Disabled.*eth1\.7.*none yet/)
  expect(screen.getByRole('alert')).toHaveTextContent('ifb1 is disabled, so everything that comes in through eth1.7 is lost.')
  await click('Add input interface')
  expect(screen.queryByRole('combobox', { name: 'Addresses' })).not.toBeInTheDocument()
  await click('Queue changes')
  expect(queuedOps()).toEqual([{ op: 'set', path: ['interfaces', 'input', 'ifb2'] }])
})

it('leaves out the options that the router lacks', async () => {
  routerHas([
    ...['vni', 'parameters ip ttl', 'gpe'].map((option) => `interfaces vxlan * ${option}`),
    ...['source-interface', 'mode', 'mtu'].map((option) => `interfaces pseudo-ethernet * ${option}`),
  ])
  const { unmount } = renderWithProviders(<VxlanPage />)
  await row('vxlan0')
  await click('Edit VXLAN interface vxlan0')
  await click('Extensions')
  expect(screen.getByLabelText(/\(GPE\)$/)).toBeInTheDocument()
  expect(screen.queryByLabelText(/\(GBP\)$/)).not.toBeInTheDocument()
  unmount()

  renderWithProviders(<PseudoEthernetPage />)
  await userEvent.click(await screen.findByRole('button', { name: 'Edit pseudo-Ethernet interface peth0' }))
  expect(choice('Others on the same card')).toBeInTheDocument()
  expect(screen.queryByText('EVPN')).not.toBeInTheDocument()
})

it.each([
  ['2026.03', 'The default is 16.', /stops the others/],
  ['2026.12.24-0014-rolling', 'The default is 64.', undefined],
])('explains how VyOS %s behaves', async (version, ttl, tunnel) => {
  server.use(http.get('/api/system/info', () => HttpResponse.json({ hostname: 'r', version, loginBanner: '' })))
  const hover = async (label: string) => {
    const hint = field(label).closest('.mantine-InputWrapper-root')!.querySelector<HTMLElement>('[aria-label]')!
    await userEvent.hover(hint)
  }
  const { unmount } = renderWithProviders(<VxlanPage />)
  await row('vxlan0')
  await click('Edit VXLAN interface vxlan0')
  await click('Packets on the way')
  await hover('Time to live (TTL)')
  expect(await screen.findByText(new RegExp(ttl))).toBeInTheDocument()
  unmount()

  renderWithProviders(<L2tpv3Page />)
  await row('l2tpeth0')
  await click('Edit L2TPv3 interface l2tpeth0')
  await hover('Own tunnel ID')
  expect(await screen.findByText(/^Any number\./)).toBeInTheDocument()
  if (tunnel) expect(screen.getByText(tunnel)).toBeInTheDocument()
  else expect(screen.queryByText(/stops the others/)).not.toBeInTheDocument()
})
