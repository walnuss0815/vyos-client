import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, expect, it } from 'vitest'
import { get } from '../../lib/queuedRows'
import { queueChanges, usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders, routerHas } from '../../test/testUtils'
import VppAclsPage from './VppAclsPage'
import VppCgnatPage from './VppCgnatPage'
import VppInterfacePage from './VppInterfacePage'
import VppInterfacesPage from './VppInterfacesPage'
import VppLayout, { VppPages } from './VppLayout'
import VppNat44Page from './VppNat44Page'
import VppOverviewPage from './VppOverviewPage'
import VppTrafficExportPage from './VppTrafficExportPage'

const READY = {
  option: {
    kernel: { cpu: { 'isolate-cpus': '2-3' }, memory: { 'hugepage-size': { '2M': { 'hugepage-count': '2048' } } } },
  },
}

const INTERFACES = {
  ethernet: { eth0: { address: 'dhcp' }, eth1: { address: '192.0.2.1/24', vif: { '10': {} } }, eth2: {}, eth3: {} },
  bridge: { br0: { member: { interface: { eth3: {} } } } },
}

const VPP = {
  settings: { interface: { eth1: {}, eth2: {} } },
  acl: {
    ip: {
      'tag-name': { web: { rule: { '10': { action: 'permit', protocol: 'tcp', destination: { port: '443' } } } } },
      interface: { eth1: { input: { 'acl-tag': { '10': { 'tag-name': 'web' } } } } },
    },
  },
}

const APP_PORT = window.location.port || '443'

let config: Record<string, unknown>
let requests: string[]

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
// An empty list has its add button twice.
const click = (name: string | RegExp) => userEvent.click(screen.getAllByRole('button', { name })[0])
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const queueFromDrawer = () => userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Queue changes' }))
/** Adds a value to a field with several. */
const add = (name: string, value: string) => userEvent.type(choice(name), `${value}{Enter}`)

function open(page: string) {
  return renderWithProviders(
    <Routes>
      <Route path="/system/vpp" element={<VppLayout />}>
        <Route element={<VppPages />}>
          <Route path="overview" element={<VppOverviewPage />} />
          <Route path="interfaces" element={<VppInterfacesPage />} />
          <Route path="interfaces/:type" element={<VppInterfacePage />} />
          <Route path="nat44" element={<VppNat44Page />} />
          <Route path="cgnat" element={<VppCgnatPage />} />
          <Route path="acls" element={<VppAclsPage />} />
          <Route path="traffic-export" element={<VppTrafficExportPage />} />
        </Route>
      </Route>
    </Routes>,
    { route: `/system/vpp/${page}` },
  )
}

/** The interface with the address of the address bar, and what the backend says about the way back to the user. */
const connect = (named: string | undefined, clientInterface?: string) => {
  const port = (name: string) => ({
    name,
    mtu: 1500,
    operState: 'up',
    adminState: 'up',
    addresses: [{ family: 'inet', address: name === named ? 'localhost' : `192.0.2.${name.slice(3)}`, prefixLen: 24, scope: 'global' }],
  })
  server.use(
    http.get('/api/interfaces', () => HttpResponse.json({ interfaces: ['eth0', 'eth1', 'eth2', 'eth3'].map(port) })),
    http.get('/api/access-addresses', () =>
      HttpResponse.json({ client: '203.0.113.9', clientRoute: '', clientGateways: [], clientInterface, gateways: [], incomplete: false, proxied: false }),
    ),
  )
}
const CANT_TELL = "The app can't tell which interface you are connected through."

beforeEach(() => {
  config = { interfaces: INTERFACES, vpp: VPP, system: READY, service: {} }
  requests = []
  usePendingChangesStore.setState({ changes: [], droppedSecretPaths: [] })
  sessionStorage.clear()
  const port = (name: string, address?: string) => ({
    name,
    mtu: 1500,
    operState: 'up',
    adminState: 'up',
    addresses: address ? [{ family: 'inet', address, prefixLen: 24, scope: 'global' }] : [],
  })
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      const path = new URL(request.url).searchParams.get('path')
      return HttpResponse.json({ data: path ? (get(config, path.split('/')) ?? {}) : config })
    }),
    http.get('/api/interfaces', () =>
      // The tests open the app at localhost.
      HttpResponse.json({ interfaces: [port('eth0'), port('eth1', 'localhost'), port('eth2'), port('eth3')] }),
    ),
    http.get('/api/system/info', () => HttpResponse.json({ hostname: 'r', version: '2026.12.24-0014-rolling', loginBanner: '' })),
    http.get('/api/vpp/status', ({ request }) => {
      requests.push(request.url)
      return HttpResponse.json({ interfaces: [{ name: 'eth1', up: true }, { name: 'eth2', up: false }] })
    }),
  )
})

it('switches VPP on, and says what is missing and what stops working', async () => {
  config = {
    interfaces: INTERFACES,
    firewall: { zone: { lan: { member: { interface: 'eth1' } } }, 'global-options': {} },
    nat: { source: { rule: { '10': { 'outbound-interface': { name: 'eth1.10' } } } } },
  }
  server.use(http.get('/api/vpp/status', () => HttpResponse.json({ error: 'not configured' }, { status: 404 })))
  open('overview')
  await userEvent.click(await screen.findByRole('button', { name: 'Switch on VPP dataplane' }))
  expect(screen.getByText('Reserved CPUs: at least 1, now 0.')).toBeInTheDocument()
  expect(screen.getByText('Memory pages of 2 MB: at least 1616, now 0.')).toBeInTheDocument()

  await click('Queue changes')
  expect(screen.getByText('VPP needs at least one card.')).toBeInTheDocument()
  await click('Add card')
  await fill(choice('Card'), 'eth3')
  expect(screen.getByText(/Take it out of br0 first/)).toBeInTheDocument()
  expect(screen.queryByText('You can lose access')).not.toBeInTheDocument()
  await fill(choice('Card'), 'eth1')
  expect(await screen.findByText(/between its cards: Firewall: Zone lan, NAT: Source rule 10\./)).toBeInTheDocument()
  expect(screen.getByText('You can lose access')).toBeInTheDocument()
  expect(screen.getByText(/connected to this app through eth1/)).toBeInTheDocument()
  await fill(field('Main memory'), '512M')
  expect(screen.getByText('At least 1G.')).toBeInTheDocument()
  await fill(field('Main memory'), '2G')
  await click('Queue changes')
  expect(queuedOps()).toEqual([
    { op: 'set', path: ['vpp', 'settings', 'resource-allocation', 'memory', 'main-heap-size'], value: '2G' },
    { op: 'set', path: ['vpp', 'settings', 'interface', 'eth1'] },
  ])
})

const BLIND = "The firewall doesn't see traffic between cards of VPP"
const RESTARTS = 'Every change restarts VPP. Its cards pass no traffic for about 15 seconds.'

it('warns in the form that switches VPP on, and about the restart once something is changed', async () => {
  config = { interfaces: INTERFACES, system: READY, service: {} }
  open('overview')
  await userEvent.click(await screen.findByRole('button', { name: 'Switch on VPP dataplane' }))
  expect(screen.getByText(BLIND)).toBeInTheDocument()
  expect(screen.queryByText(RESTARTS)).not.toBeInTheDocument()
  await fill(field('Main memory'), '2G')
  expect(screen.getByText(RESTARTS)).toBeInTheDocument()
})

it('warns about the restart above the form of a running VPP only once something is changed', async () => {
  open('overview')
  await screen.findByText(BLIND)
  await screen.findByRole('form', { name: 'VPP dataplane settings' })
  expect(screen.queryByText(RESTARTS)).not.toBeInTheDocument()
  await fill(field('Main memory'), '2G')
  expect(screen.getByText(RESTARTS)).toBeInTheDocument()
})

it('shows the state, and keeps a card that VPP still uses', async () => {
  open('overview')
  const row = (await screen.findByRole('cell', { name: 'eth2' })).closest('tr')!
  expect(row).toHaveTextContent('Down')
  await click('Remove card 1')
  expect(screen.getByText('eth1 is still used by VPP dataplane: IP ACLs of eth1.')).toBeInTheDocument()
})

it('shows why VPP does not run', async () => {
  server.use(http.get('/api/vpp/status', () => HttpResponse.json({ problem: 'VPP is not running: no memory', interfaces: [] })))
  open('overview')
  expect(await screen.findByText('VPP is not running: no memory')).toBeInTheDocument()
})

it('removes the interfaces and the exporter together with VPP', async () => {
  config.interfaces = { ...INTERFACES, vpp: { loopback: { vpplo0: {} } } }
  config.service = { monitoring: { prometheus: { 'vpp-exporter': {} } } }
  open('overview')
  await userEvent.click(await screen.findByRole('button', { name: 'Remove VPP dataplane' }))
  expect(screen.getByText(/through eth1\. It stops for a moment/)).toBeInTheDocument()
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove' }))
  await click('Remove what belongs to VPP too')
  expect(queuedOps()).toEqual([
    { op: 'delete', path: ['vpp'] },
    { op: 'delete', path: ['interfaces', 'vpp'] },
    { op: 'delete', path: ['service', 'monitoring', 'prometheus', 'vpp-exporter'] },
  ])
  await waitFor(() => expect(screen.queryByText('VyOS will reject the next commit')).not.toBeInTheDocument())
})

it('lists the types of interfaces and adds a bridge', async () => {
  config.interfaces = { ...INTERFACES, vpp: { loopback: { vpplo0: {} } } }
  open('interfaces')
  expect((await screen.findByRole('link', { name: 'Loopback' })).closest('tr')).toHaveTextContent(/In use.*1 interface/)
  await userEvent.click(screen.getByRole('link', { name: 'Bridge' }))
  await userEvent.click((await screen.findAllByRole('button', { name: 'Add bridge' }))[0])
  expect(field('Name')).toHaveValue('vppbr1')
  expect(screen.queryByRole('combobox', { name: 'Addresses' })).not.toBeInTheDocument()
  await click('Add member')
  await fill(choice('Interface'), 'eth1.10')
  expect(screen.getByText('A VLAN of a card is not possible here.')).toBeInTheDocument()
  await fill(choice('Interface'), 'vpplo0')
  await userEvent.click(screen.getByRole('checkbox', { name: /own interface in the bridge/ }))
  await queueFromDrawer()
  expect(queuedOps()).toEqual([
    { op: 'set', path: ['interfaces', 'vpp', 'bridge', 'vppbr1', 'member', 'interface', 'vpplo0', 'bvi'] },
  ])
})

it('adds a GRE tunnel', async () => {
  open('interfaces/gre')
  await userEvent.click((await screen.findAllByRole('button', { name: 'Add GRE tunnel' }))[0])
  await queueFromDrawer()
  expect(screen.getByText('Enter the address of the other side.')).toBeInTheDocument()
  await fill(choice('Local address'), '192.0.2.1')
  await fill(field('Remote address'), '192.0.2.2')
  await fill(field('Key'), '7')
  await queueFromDrawer()
  const path = ['interfaces', 'vpp', 'gre', 'vppgre0']
  expect(queuedOps()).toEqual([
    { op: 'set', path: [...path, 'source-address'], value: '192.0.2.1' },
    { op: 'set', path: [...path, 'remote'], value: '192.0.2.2' },
    { op: 'set', path: [...path, 'key'], value: '7' },
  ])
})

it('warns that NAT44 cuts off the router, until there is an exclusion', async () => {
  open('nat44')
  await userEvent.click(await screen.findByRole('button', { name: 'Switch on NAT44' }))
  await add('Inside interfaces', 'eth2')
  await add('Outside interfaces', 'eth1')
  expect(await screen.findByText('You will lose access')).toBeInTheDocument()
  await add('Translate to the address of', 'eth1.10')
  expect(screen.getByText(/A VLAN is not possible here/)).toBeInTheDocument()
  await userEvent.type(choice('Translate to the address of'), '{Backspace}')
  await click('Queue changes')
  expect(screen.getByText(/or add a static rule first/)).toBeInTheDocument()
  await add('Translate to the address of', 'eth1')
  await click('Queue changes')
  const path = ['vpp', 'nat', 'nat44']
  expect(queuedOps()).toHaveLength(3)

  await click('Add exclusion')
  await fill(choice('Or the address of interface'), 'eth1')
  await userEvent.selectOptions(choice('Protocol'), 'tcp')
  await queueFromDrawer()
  expect(screen.getByText('Enter a port, or choose all protocols.')).toBeInTheDocument()
  await fill(within(screen.getByRole('dialog')).getByRole('textbox', { name: 'Port' }), APP_PORT)
  await queueFromDrawer()
  expect(queuedOps().slice(3)).toEqual([
    { op: 'set', path: [...path, 'exclude', 'rule', '10', 'local-port'], value: APP_PORT },
    { op: 'set', path: [...path, 'exclude', 'rule', '10', 'protocol'], value: 'tcp' },
    { op: 'set', path: [...path, 'exclude', 'rule', '10', 'external-interface'], value: 'eth1' },
  ])
  await waitFor(() => expect(screen.queryByText('You will lose access')).not.toBeInTheDocument())
})

const NAT44 = { interface: { inside: 'eth2', outside: 'eth1' }, 'address-pool': { translation: { interface: 'eth1' } } }
const nat44With = (rules: object) => ({ ...VPP, nat: { nat44: { ...NAT44, exclude: { rule: rules } } } })

it.each([
  ['for another service', { 'external-interface': 'eth1', protocol: 'tcp', 'local-port': '22' }, false],
  ['of another interface', { 'external-interface': 'eth2' }, false],
  ['for everything', { 'external-interface': 'eth1' }, true],
  ['for the address of the router', { 'local-address': 'localhost', protocol: 'tcp', 'local-port': APP_PORT }, true],
])('knows whether an exclusion %s keeps this app reachable', async (_, exclusion, isOpen) => {
  config.vpp = nat44With({ '10': exclusion })
  open('nat44')
  const remove = await screen.findByRole('button', { name: 'Delete NAT44 exclusion 10' })
  if (!isOpen) {
    expect(await screen.findByText('You will lose access')).toBeInTheDocument()
    await userEvent.click(remove)
    expect(queuedOps()).toHaveLength(1)
    return
  }
  await waitFor(() => expect(screen.queryByText('You will lose access')).not.toBeInTheDocument())
  await userEvent.click(remove)
  expect(screen.getByText(/through eth1\. Without this exclusion, NAT44 cuts you off/)).toBeInTheDocument()
  expect(queuedOps()).toEqual([])
})

it('asks before the last exclusion of an interface goes if the connection is not known', async () => {
  connect(undefined)
  config.vpp = nat44With({ '10': { 'external-interface': 'eth1' } })
  open('nat44')
  await userEvent.click(await screen.findByRole('button', { name: 'Delete NAT44 exclusion 10' }))
  expect(screen.getByRole('dialog')).toHaveTextContent(`${CANT_TELL} If it is eth1, NAT44 cuts you off without this exclusion.`)
  expect(queuedOps()).toEqual([])
})

it('says that access can be lost, not that it will, if the connection is not known', async () => {
  connect(undefined)
  open('nat44')
  await userEvent.click(await screen.findByRole('button', { name: 'Switch on NAT44' }))
  await add('Inside interfaces', 'eth2')
  await add('Outside interfaces', 'eth1')
  expect(await screen.findByText('You can lose access')).toBeInTheDocument()
  expect(screen.queryByText('You will lose access')).not.toBeInTheDocument()
})

it('deletes an exclusion without asking if another one keeps this app reachable', async () => {
  config.vpp = nat44With({ '10': { 'external-interface': 'eth1' }, '20': { 'local-address': 'localhost' } })
  open('nat44')
  await userEvent.click(await screen.findByRole('button', { name: 'Delete NAT44 exclusion 10' }))
  expect(queuedOps()).toHaveLength(1)
  await click('Delete NAT44 exclusion 20')
  expect(screen.getByText(/Without this exclusion/)).toBeInTheDocument()
})

it('checks whether the addresses of CGNAT rules fit', async () => {
  config.vpp = { ...VPP, nat: { cgnat: { rule: { '10': { 'inside-prefix': '100.64.0.0/16', 'outside-prefix': '198.51.100.0/28' } } } } }
  open('cgnat')
  await userEvent.click((await screen.findAllByRole('button', { name: 'Add rule' }))[0])
  await fill(field('Inside addresses'), '100.65.0.0/28')
  await fill(field('Outside addresses'), '203.0.113.0/24')
  expect(screen.getByText(/at least as many inside as outside addresses/)).toBeInTheDocument()
  expect(screen.queryByText('Little main memory is left')).not.toBeInTheDocument()
  await fill(field('Inside addresses'), '100.65.0.0/16')
  expect(screen.getByText(/All rules together need 2.93 GB of 3.00 GB/)).toBeInTheDocument()
  await fill(field('Inside addresses'), '100.66.0.0/15')
  expect(screen.getByText(/^Needs 2.93 GB, and the other rules 1.46 GB, but VPP only has 3.00 GB/)).toBeInTheDocument()
  await queueFromDrawer()
  expect(queuedOps()).toEqual([])
})

it('says that CGNAT still needs a rule', async () => {
  open('cgnat')
  await userEvent.click(await screen.findByRole('button', { name: 'Switch on CGNAT' }))
  await add('Inside interfaces', 'eth2')
  await add('Outside interfaces', 'eth2')
  expect(screen.getByText("eth2 can't be on both sides.")).toBeInTheDocument()
  await userEvent.type(choice('Outside interfaces'), '{Backspace}')
  await add('Outside interfaces', 'eth1')
  await click('Queue changes')
  expect(await screen.findByText('CGNAT: add a rule.')).toBeInTheDocument()
  await click('Add rule')
  await fill(field('Inside addresses'), '100.64.0.0/16')
  await fill(field('Outside addresses'), '198.51.100.0/28')
  await queueFromDrawer()
  await waitFor(() => expect(screen.queryByText('CGNAT: add a rule.')).not.toBeInTheDocument())
})

it('adds an ACL with a rule and puts it on an interface', async () => {
  open('acls')
  await userEvent.click((await screen.findAllByRole('button', { name: 'Add IP ACL' }))[0])
  await fill(field('Name'), 'lan')
  await queueFromDrawer()
  expect(await screen.findByText('Add a rule to the IP ACL lan.')).toBeInTheDocument()
  await click('Add rule to lan')
  await queueFromDrawer()
  expect(screen.getByText('Choose an action.')).toBeInTheDocument()
  await userEvent.selectOptions(choice('Action'), 'permit')
  await fill(field('Source'), '2001:db8::/32')
  expect(screen.getByText('Enter ::/0 for every IPv6 destination.')).toBeInTheDocument()
  await fill(field('Source'), '10.0.0.0/8')
  await queueFromDrawer()

  await click('Edit IP ACLs of interface eth1')
  expect(screen.getByText('You can lose access')).toBeInTheDocument()
  await add('ACLs for incoming traffic', 'lan')
  await queueFromDrawer()
  const acl = ['vpp', 'acl', 'ip']
  expect(queuedOps()).toEqual([
    { op: 'set', path: [...acl, 'tag-name', 'lan'] },
    { op: 'set', path: [...acl, 'tag-name', 'lan', 'rule', '10', 'action'], value: 'permit' },
    { op: 'set', path: [...acl, 'tag-name', 'lan', 'rule', '10', 'source', 'prefix'], value: '10.0.0.0/8' },
    { op: 'delete', path: [...acl, 'interface', 'eth1', 'input'] },
    { op: 'set', path: [...acl, 'interface', 'eth1', 'input', 'acl-tag', '10', 'tag-name'], value: 'web' },
    { op: 'set', path: [...acl, 'interface', 'eth1', 'input', 'acl-tag', '20', 'tag-name'], value: 'lan' },
  ])
})

it('warns before an ACL stops permitting the own connection', async () => {
  open('acls')
  const warning = /through eth1\. If no other rule permits your connection, you lose access/
  await userEvent.click(await screen.findByRole('button', { name: 'Edit IP ACL web rule 10' }))
  await fill(field('Description'), 'web')
  expect(screen.queryByText(warning)).not.toBeInTheDocument()
  await userEvent.selectOptions(choice('Action'), 'deny')
  expect(screen.getByText(warning)).toBeInTheDocument()
  await userEvent.selectOptions(choice('Action'), 'permit')
  await queueFromDrawer()

  await click('Delete IP ACL web rule 10')
  expect(screen.getByText(warning)).toBeInTheDocument()
  expect(queuedOps()).toHaveLength(1)
})

it('warns in general if it is not known which interface the connection uses', async () => {
  // The browser is connected by a name, not by an address of an interface.
  connect(undefined)
  open('acls')
  await userEvent.click(await screen.findByRole('button', { name: 'Edit IP ACLs of interface eth1' }))
  expect(await screen.findByText('You can lose access')).toBeInTheDocument()
  expect(screen.getByText(new RegExp(`${CANT_TELL} An ACL drops everything that it doesn't permit`))).toBeInTheDocument()
  await click('Cancel')

  await click('Delete IP ACL web rule 10')
  expect(screen.getByText(new RegExp(`${CANT_TELL} If it is eth1, and no other rule permits your connection, you lose access`))).toBeInTheDocument()
  expect(queuedOps()).toEqual([])
})

it.each([
  ['asks about an ACL if only the address bar names another interface, such as with a VRF', 'eth0', undefined, true],
  ['does not ask about an ACL if the backend is certain of another interface', undefined, 'eth0', false],
  ['asks about an ACL if the backend is certain of its interface', undefined, 'eth1', true],
])('%s', async (_, named, clientInterface, asks) => {
  connect(named, clientInterface)
  open('acls')
  const remove = await screen.findByRole('button', { name: 'Delete IP ACL web rule 10' })
  await waitFor(() => expect(remove).not.toHaveAttribute('aria-disabled'))
  await userEvent.click(remove)
  expect(screen.queryAllByRole('dialog')).toHaveLength(asks ? 1 : 0)
  expect(queuedOps()).toHaveLength(asks ? 0 : 1)
})

it('locks what asks about the connection until it is known', async () => {
  server.use(http.get('/api/access-addresses', () => new Promise(() => {})))
  config.vpp = nat44With({ '10': { 'external-interface': 'eth1' } })
  for (const [page, button] of [
    ['acls', 'Delete IP ACL web rule 10'],
    ['nat44', 'Delete NAT44 exclusion 10'],
    ['overview', 'Remove VPP dataplane'],
  ]) {
    const view = open(page)
    const remove = await screen.findByRole('button', { name: button })
    expect(remove.hasAttribute('aria-disabled') || remove.hasAttribute('disabled')).toBe(true)
    view.unmount()
  }
})

it('warns in general about the cards of VPP if the connection is not known', async () => {
  connect(undefined)
  open('overview')
  await screen.findByRole('form', { name: 'VPP dataplane settings' })
  await fill(field('Main memory'), '2G')
  expect(await screen.findByText('You can lose access')).toBeInTheDocument()
  expect(screen.getByText(new RegExp(`${CANT_TELL} If it is a card of VPP, it stops for about 15 seconds`))).toBeInTheDocument()
  await click('Remove VPP dataplane')
  expect(screen.getByRole('dialog')).toHaveTextContent(`${CANT_TELL} If it is a card of VPP, you lose access for a moment.`)
})

it('does not warn about the cards of VPP if the connection uses another one', async () => {
  connect(undefined, 'eth0')
  open('overview')
  await screen.findByRole('form', { name: 'VPP dataplane settings' })
  await fill(field('Main memory'), '2G')
  await waitFor(() => expect(screen.getByRole('button', { name: 'Remove VPP dataplane' })).toBeEnabled())
  expect(screen.queryByText('You can lose access')).not.toBeInTheDocument()
  await click('Remove VPP dataplane')
  expect(screen.getByRole('dialog')).not.toHaveTextContent(/can't tell|connected/)
})

it('says that CGNAT can cost access if the connection is not known', async () => {
  connect(undefined)
  open('cgnat')
  await userEvent.click(await screen.findByRole('button', { name: 'Switch on CGNAT' }))
  await add('Inside interfaces', 'eth2')
  expect(await screen.findByText('You can lose access')).toBeInTheDocument()
})

it('does not warn about an ACL of another interface', async () => {
  config.vpp = { ...VPP, acl: { ip: { ...VPP.acl.ip, interface: { eth2: VPP.acl.ip.interface.eth1 } } } }
  open('acls')
  await userEvent.click(await screen.findByRole('button', { name: 'Delete IP ACL web rule 10' }))
  expect(queuedOps()).toHaveLength(1)
})

it('deletes the type together with its last ACL', async () => {
  open('acls')
  await userEvent.click(await screen.findByRole('button', { name: 'Delete IP ACL web' }))
  expect(screen.getByText(/Used by eth1. Without it, everything passes there/)).toBeInTheDocument()
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }))
  expect(queuedOps()).toEqual([{ op: 'delete', path: ['vpp', 'acl', 'ip'] }])
  await click('Restore IP ACL web')
  expect(queuedOps()).toEqual([])
})

it('sets up IPFIX, and sFlow with the service of the router', async () => {
  open('traffic-export')
  await userEvent.click(await screen.findByRole('button', { name: 'Switch on IPFIX' }))
  await click('Add interface')
  await fill(choice('Interface'), 'eth1.10')
  await click('Add IPFIX collector')
  await fill(field('Address'), '192.0.2.9')
  await click('Queue changes')
  expect(screen.getByText('Enter an address of this router.')).toBeInTheDocument()
  await fill(field('Source address'), '2001:db8::1')
  expect(screen.getByText('Enter an IPv4 address.')).toBeInTheDocument()
  await fill(field('Source address'), '192.0.2.1')
  await click('Queue changes')
  expect(queuedOps()).toEqual([
    { op: 'set', path: ['vpp', 'ipfix', 'interface', 'eth1.10'] },
    { op: 'set', path: ['vpp', 'ipfix', 'collector', '192.0.2.9', 'source-address'], value: '192.0.2.1' },
  ])

  await click('Switch on sFlow of VPP')
  expect(screen.getByText(/There is no collector for sFlow yet/)).toBeInTheDocument()
  await add('Network cards', 'eth2')
  await userEvent.click(within(screen.getByRole('form', { name: 'sFlow of VPP settings' })).getByRole('button', { name: 'Queue changes' }))
  expect(queuedOps().slice(2)).toEqual([
    { op: 'set', path: ['system', 'sflow', 'vpp'] },
    { op: 'set', path: ['vpp', 'sflow', 'interface'], value: 'eth2', additive: true },
  ])
  expect(await screen.findByText(/sFlow: add a collector/)).toBeInTheDocument()
})

it('asks for a card if other parts of VPP are queued first', async () => {
  config.vpp = {}
  queueChanges([{ op: 'set', path: ['vpp', 'nat', 'cgnat', 'rule', '10'] }], { kind: 'new', text: 'x' })
  open('cgnat')
  expect(await screen.findByText('Add a network card for VPP on the page Overview.')).toBeInTheDocument()
})

it('has no MAC address for a loopback interface on a router without the option', async () => {
  routerHas([...['address', 'mtu', 'description'].map((option) => `interfaces vpp loopback * ${option}`), 'vpp settings'])
  open('interfaces/loopback')
  await userEvent.click((await screen.findAllByRole('button', { name: 'Add loopback interface' }))[0])
  expect(field('MTU')).toBeInTheDocument()
  expect(screen.queryByLabelText('MAC address')).not.toBeInTheDocument()
})

it('has only the settings that the router has', async () => {
  routerHas(['vpp settings interface-rx-mode', 'vpp settings resource-allocation memory stats size'])
  open('overview')
  await userEvent.click(await screen.findByRole('button', { name: 'More about memory' }))
  expect(field('Memory for counters')).toBeInTheDocument()
  expect(screen.queryByRole('checkbox', { name: 'Count for each part of VPP' })).not.toBeInTheDocument()
})
