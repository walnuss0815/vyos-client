import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, expect, it } from 'vitest'
import { expectFields, olderRouter, openGroups } from '../../test/olderRouter'
import { fill, renderWithProviders } from '../../test/testUtils'
import { click, loadVpn, openDrawer, queuedOps, queueDrawer, resetQueue } from '../vpn/vpnTestUtils'
import ConfigSyncPage from './ConfigSyncPage'
import DhcpClassesPage from './DhcpClassesPage'
import DhcpNetworksPage from './DhcpNetworksPage'
import Dhcpv6NetworkPage from './Dhcpv6NetworkPage'
import Dhcpv6ServerPage from './Dhcpv6ServerPage'
import DnsForwardingPage from './DnsForwardingPage'
import HttpsPage from './HttpsPage'
import IpoeServerPage from './IpoeServerPage'
import MonitoringPage from './MonitoringPage'
import PppoeServerPage from './PppoeServerPage'
import RouterAdvertInterfacePage from './RouterAdvertInterfacePage'
import SshPage from './SshPage'

const SUBNET6 = {
  'subnet-id': '1',
  range: { 1: { start: '2001:db8::1', stop: '2001:db8::9' } },
  'static-mapping': { printer: { mac: '02:00:00:00:00:01' } },
}
const SERVICE = {
  ssh: { ciphers: ['aes256-ctr'] },
  'config-sync': { mode: 'load', secondary: { address: '192.0.2.2', key: '••••' }, section: { nat: {} } },
  https: { port: '8443' },
  dns: { forwarding: { 'listen-address': '192.0.2.1', 'allow-from': '192.0.2.0/24' } },
  'router-advert': { interface: { eth1: { prefix: { '::/64': {} } } } },
  'dhcp-server': { 'client-class': {}, 'shared-network-name': {} },
  'dhcpv6-server': { 'shared-network-name': { LAN: { subnet: { '2001:db8::/64': SUBNET6 } } } },
  'pppoe-server': { interface: { eth1: {} } },
  'ipoe-server': { interface: { eth1: {} } },
  monitoring: {
    prometheus: { 'node-exporter': {}, 'frr-exporter': {} },
    telegraf: { influxdb: { url: 'https://influx.example.com' }, loki: { url: 'http://192.0.2.30' } },
    'zabbix-agent': { server: '192.0.2.10' },
  },
}

beforeEach(() => {
  resetQueue()
  loadVpn({}, { service: SERVICE })
})

const page = (path: string, name: string, element: ReactElement) => (
  <Routes>
    <Route path={`${path}/:name`} element={element} />
    <Route path="*" element={name} />
  </Routes>
)

interface Case {
  name: string
  ui: ReactElement
  route?: string
  form: RegExp
  base: string
  options: string[]
  present: string[]
  absent: string[]
}

const RADIUS = ['Sign the requests', 'Only accept signed answers']

const CASES: Case[] = [
  {
    name: 'SSH',
    ui: <SshPage />,
    form: /^SSH/,
    base: 'service ssh',
    options: ['port', 'ciphers', 'trusted-user-ca'],
    present: ['Ports', 'Ciphers', 'Trusted user CA'],
    absent: ['Security keys need their PIN', 'Security keys need a touch'],
  },
  {
    name: 'config sync',
    ui: <ConfigSyncPage />,
    form: /^Config sync/,
    base: 'service config-sync',
    options: ['secondary address'],
    present: ['Address', 'What is copied'],
    absent: ['Leave out', 'Paths that are not copied'],
  },
  {
    name: 'the HTTPS API',
    ui: <HttpsPage />,
    form: /^HTTPS API/,
    base: 'service https',
    options: ['port', 'certificates certificate', 'certificates ca-certificate', 'api rest debug'],
    present: ['Port', 'CA certificate', 'Log failed commits in detail'],
    absent: [
      'Clients with a certificate',
      'Ask clients for a certificate',
      'Tokens instead of API keys',
      'OpenID Connect issuer',
      'Own tokens valid for (seconds)',
      'TLS versions',
    ],
  },
  {
    name: 'DNS forwarding',
    ui: <DnsForwardingPage />,
    form: /^DNS forwarding/,
    base: 'service dns forwarding',
    options: ['listen-address', 'serve-stale-extension', 'timeout'],
    present: ['Age of answers', 'Use expired answers (times 30 seconds)', 'Wait for an answer (milliseconds)'],
    absent: [
      'Remember at least (seconds)',
      'Renew early (percent)',
      'Names below a missing one',
      'Never ask',
      'Domain for security notices',
      'Zones to load completely',
      'Zones',
    ],
  },
  {
    name: 'the Prometheus FRR exporter',
    ui: <MonitoringPage />,
    form: /^Prometheus FRR/,
    base: 'service monitoring prometheus frr-exporter',
    options: ['port', 'vrf'],
    present: ['Port', 'VRF'],
    absent: ['Additional values', 'BGP: L2VPN', 'Description of BGP neighbors', 'OSPF instances'],
  },
  {
    name: 'the Zabbix agent',
    ui: <MonitoringPage />,
    form: /^Zabbix/,
    base: 'service monitoring zabbix-agent',
    options: ['port', 'server'],
    present: ['Port', 'Zabbix servers'],
    absent: ['VRF'],
  },
  {
    name: 'Telegraf',
    ui: <MonitoringPage />,
    form: /^Telegraf/,
    base: 'service monitoring telegraf',
    options: ['vrf', 'source', 'influxdb url'],
    present: ['Other options', 'VRF', 'What to collect', 'Organization'],
    absent: [
      'Also collect from other places',
      'Also send the values of the FRR exporter',
      'Prometheus addresses',
      'Collect values every',
      'Spread collecting over',
      'Send values every',
      'Spread sending over',
      'Tags',
      'Detailed log',
      'Encryption',
      'CA certificate',
      "Don't check the certificate",
    ],
  },
  {
    name: 'router advertisements',
    ui: page('/ra', 'the list', <RouterAdvertInterfacePage />),
    route: '/ra/eth1',
    form: /^router advertisements/,
    base: 'service router-advert interface *',
    options: ['hop-limit', 'auto-ignore', 'prefix * valid-lifetime'],
    present: ['Hop limit', 'Leave out for ::/64', 'Preferred for (seconds)'],
    absent: ['Addresses of', 'Captive portal', 'When the router stops', 'Keep the name servers'],
  },
  {
    name: 'the DHCP server',
    ui: <DhcpNetworksPage />,
    form: /^DHCP server/,
    base: 'service dhcp-server',
    options: ['listen-interface', 'listen-address'],
    present: ['Where the server answers', 'Only on these interfaces'],
    absent: ['Log level'],
  },
  {
    name: 'the DHCPv6 server',
    ui: <Dhcpv6ServerPage />,
    form: /^DHCPv6 server/,
    base: 'service dhcpv6-server',
    options: ['preference'],
    present: ['Preference'],
    absent: ['Log level'],
  },
  {
    name: 'a DHCPv6 network',
    ui: page('/net', 'the list', <Dhcpv6NetworkPage />),
    route: '/net/LAN',
    form: /^DHCPv6 network/,
    base: 'service dhcpv6-server shared-network-name * option',
    options: ['nis-domain'],
    present: ['NIS domain'],
    absent: ['Time zone'],
  },
  {
    name: 'the PPPoE server',
    ui: <PppoeServerPage />,
    form: /^PPPoE/,
    base: 'service pppoe-server',
    options: ['authentication mode', 'authentication radius max-try', 'ppp-options ipv6-interface-id'],
    present: ['Method', 'Tries', 'Of this router'],
    absent: ['Accept every user name and password', 'Allowed protocols', 'Secret for calling-sid', ...RADIUS],
  },
  {
    name: 'the IPoE server',
    ui: <IpoeServerPage />,
    form: /^IPoE/,
    base: 'service ipoe-server',
    options: ['lua-file', 'authentication radius max-try'],
    present: ['User names', 'Lua file'],
    absent: [
      'Lease (seconds)',
      'Renew after (seconds)',
      'Ask others after (seconds)',
      'End session after (seconds)',
      'End idle session (seconds)',
      ...RADIUS,
    ],
  },
]

it.each(CASES)('has only the fields of $name that the router knows', async ({ ui, route, form, base, options, ...labels }) => {
  olderRouter('2025.11', base, options)
  renderWithProviders(ui, { route })
  const area = await screen.findByRole('form', { name: form })
  await openGroups()
  expectFields(labels, area)
  expect(area).not.toHaveTextContent(/older versions/i)
  expect(queuedOps()).toEqual([])
})

it('uses the former name of the SSH ciphers', async () => {
  olderRouter('2025.11', 'service ssh', ['ciphers'])
  renderWithProviders(<SshPage />)
  await userEvent.type(await screen.findByRole('combobox', { name: 'Ciphers' }), 'aes128-ctr,')
  await click('Remove aes256-ctr')
  await click('Queue changes')
  expect(queuedOps()).toEqual([
    { op: 'set', path: ['service', 'ssh', 'ciphers'], value: 'aes128-ctr', additive: true },
    { op: 'delete', path: ['service', 'ssh', 'ciphers'], value: 'aes256-ctr' },
  ])
})

it('has only the conditions of a DHCP class that the router knows', async () => {
  const options = ['disable', 'relay-agent-information circuit-id', 'relay-agent-information remote-id']
  olderRouter('2026.03', 'service dhcp-server client-class *', options)
  renderWithProviders(<DhcpClassesPage />)
  const drawer = await openDrawer('Add client class')
  await openGroups()
  expectFields(
    {
      present: ['Which devices (all of these)', 'Circuit ID of the relay', 'Remote ID of the relay', 'Disable this class'],
      absent: ['Vendor class contains', 'Vendor class is exactly', 'Host name contains', 'Host name is exactly', 'Settings for the devices', 'Boot file', 'Time zone'],
    },
    screen.getByRole('dialog'),
  )
  expect(drawer.queryByText(/PXEClient/)).not.toBeInTheDocument()
  await fill(drawer.getByRole('textbox', { name: 'Name' }), 'PORT1')
  await queueDrawer()
  const circuit = drawer.getByRole('textbox', { name: 'Circuit ID of the relay' })
  expect(circuit).toHaveAccessibleDescription(/Enter what the devices have in common/)
  await fill(circuit, 'eth1')
  await queueDrawer()
  expect(queuedOps()).toEqual([
    {
      op: 'set',
      path: ['service', 'dhcp-server', 'client-class', 'PORT1', 'relay-agent-information', 'circuit-id'],
      value: 'eth1',
    },
  ])
})

it('has no time zone for ranges and reservations of a DHCPv6 subnet', async () => {
  const at = ['', 'range * ', 'static-mapping * '].map((list) => `${list}option nis-domain`)
  olderRouter('2025.11', 'service dhcpv6-server shared-network-name * subnet *', at)
  renderWithProviders(page('/net', 'the list', <Dhcpv6NetworkPage />), { route: '/net/LAN' })
  const drawer = await openDrawer('Edit subnet 2001:db8::/64')
  await openGroups()
  expect(drawer.getAllByRole('textbox', { name: 'NIS domain' })).toHaveLength(3)
  expect(drawer.queryByRole('combobox', { name: 'Time zone' })).not.toBeInTheDocument()
})

it('says what the monitoring of an older version does in another way', async () => {
  olderRouter('2025.11', 'service monitoring', ['telegraf influxdb url', 'telegraf loki url'])
  loadVpn({}, { service: SERVICE, vpp: { settings: {} } })
  renderWithProviders(<MonitoringPage />)
  const form = within(await screen.findByRole('form', { name: /^Telegraf/ }))
  const [influxdb, loki] = form.getAllByRole('textbox', { name: 'Address' })
  await userEvent.hover(influxdb.closest('.mantine-Input-wrapper')!.querySelector('[role=img], button, svg')!)
  expect(await screen.findByText(/never checks the certificate/)).toBeInTheDocument()
  await userEvent.hover(loki.closest('.mantine-Input-wrapper')!.querySelector('[role=img], button, svg')!)
  expect(await screen.findByText(/can't use a path/)).toBeInTheDocument()
  expect(screen.queryByRole('group', { name: 'Prometheus VPP exporter' })).not.toBeInTheDocument()
})
