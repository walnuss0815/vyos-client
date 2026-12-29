import { describe, expect, it } from 'vitest'
import {
  accelPppPath,
  accelPppProblems,
  accelPppSettingsToOps,
  accelPppStartToOps,
  blankAccelPppSettings,
  blankAccelPppStart,
  clientPoolToOps,
  ipv6ClientPoolToOps,
  offerDelaysError,
  parseAccelPpp,
  parseClientPools,
  parseIpv6ClientPools,
} from './vpnAccelPppForm'
import { blankAccelInterface } from './accelInterfaceForm'
import { blankVpnUser, parseRadiusServers, parseVpnUsers, radiusServersToOps, vpnUsersToOps } from './vpnAuthForm'

const L2TP = {
  l2tp: {
    'remote-access': {
      'gateway-address': '10.0.0.1',
      'default-pool': 'clients',
      'client-ip-pool': { clients: { range: ['10.0.0.10-10.0.0.20'], 'next-pool': 'more' }, more: {} },
      'client-ipv6-pool': { six: { prefix: { '2001:db8::/48': { mask: '56' }, '2001:db8:1::/48': {} } } },
      authentication: {
        protocols: ['mschap-v2'],
        'local-users': {
          username: { alice: { password: '••••', 'static-ip': '*', 'rate-limit': { upload: '1', download: '2' } } },
        },
        radius: {
          server: { '192.0.2.9': { key: '••••', port: '1645' } },
          'dynamic-author': { server: '192.0.2.1', key: '••••' },
        },
      },
      limits: { burst: '3' },
      'ipsec-settings': {
        authentication: { mode: 'pre-shared-secret', 'pre-shared-secret': '••••' },
        'ike-lifetime': '7200',
        'esp-group': 'ESP',
      },
      lns: { 'shared-secret': '••••' },
    },
  },
}
const BASE = ['vpn', 'l2tp', 'remote-access']
const l2tp = parseAccelPpp(L2TP, 'l2tp')

it('knows that only SSTP has no remote-access node', () => {
  expect(accelPppPath('l2tp', 'mtu')).toEqual([...BASE, 'mtu'])
  expect(accelPppPath('pptp')).toEqual(['vpn', 'pptp', 'remote-access'])
  expect(accelPppPath('sstp', 'mtu')).toEqual(['vpn', 'sstp', 'mtu'])
  expect(parseAccelPpp({ sstp: { mtu: '1400' } }, 'sstp')).toMatchObject({ enabled: true, mtu: '1400' })
  // For VyOS, L2TP is only on with that node.
  expect(parseAccelPpp({ l2tp: {} }, 'l2tp').enabled).toBe(false)
})

describe('settings', () => {
  it('reads them without any secret', () => {
    expect(l2tp).toMatchObject({
      enabled: true,
      gatewayAddress: '10.0.0.1',
      protocols: ['mschap-v2'],
      lnsSecret: undefined,
      ipsec: { mode: 'pre-shared-secret', secret: undefined, ikeLifetime: '7200', isSet: { secret: true } },
      changeKey: undefined,
      isSet: { lnsSecret: true, changeKey: true, ipv6PeerSecret: false },
    })
  })

  it('queues only what changed, and deletes emptied groups', () => {
    expect(accelPppSettingsToOps('l2tp', l2tp, l2tp)).toEqual([])
    expect(accelPppSettingsToOps('l2tp', l2tp, { ...l2tp, mtu: '1400', limitBurst: '', lnsSecret: null })).toEqual([
      { op: 'set', path: [...BASE, 'mtu'], value: '1400' },
      { op: 'delete', path: [...BASE, 'lns', 'shared-secret'] },
      { op: 'delete', path: [...BASE, 'limits'] },
    ])
  })

  it('changes the rare options of RADIUS and IPv6', () => {
    const values = { ...l2tp, radiusTries: '5', radiusSigns: true, radiusLimits: true, changeKey: null, ipv6PeerSecret: 'x'.repeat(16) }
    const radius = [...BASE, 'authentication', 'radius']
    expect(accelPppSettingsToOps('l2tp', l2tp, values)).toEqual([
      { op: 'set', path: [...radius, 'max-try'], value: '5' },
      { op: 'set', path: [...radius, 'message-authenticator', 'include-access-request'] },
      { op: 'set', path: [...radius, 'rate-limit', 'enable'] },
      { op: 'delete', path: [...radius, 'dynamic-author', 'key'] },
      { op: 'set', path: [...BASE, 'ppp-options', 'ipv6-peer-interface-id-secret'], value: 'x'.repeat(16) },
    ])
  })

  it('removes IPsec as a whole, because VyOS rejects what is left without a mode', () => {
    expect(accelPppSettingsToOps('l2tp', l2tp, { ...l2tp, ipsec: { ...l2tp.ipsec, mode: '' } })).toEqual([
      { op: 'delete', path: [...BASE, 'ipsec-settings'] },
    ])
  })

  it('removes the secret when a certificate takes its place, and the other way around', () => {
    const authentication = [...BASE, 'ipsec-settings', 'authentication']
    const x509 = { ...l2tp.ipsec.x509, certificate: 'router', caCertificates: ['root'] }
    const values = { ...l2tp, ipsec: { ...l2tp.ipsec, mode: 'x509', x509 } }
    expect(accelPppSettingsToOps('l2tp', l2tp, values)).toEqual([
      { op: 'set', path: [...authentication, 'mode'], value: 'x509' },
      { op: 'delete', path: [...authentication, 'pre-shared-secret'] },
      { op: 'set', path: [...authentication, 'x509', 'certificate'], value: 'router' },
      { op: 'set', path: [...authentication, 'x509', 'ca-certificate'], value: 'root', additive: true },
    ])
    expect(accelPppSettingsToOps('l2tp', values, { ...l2tp, ipsec: { ...l2tp.ipsec, secret: 'new' } })).toEqual([
      { op: 'set', path: [...authentication, 'mode'], value: 'pre-shared-secret' },
      { op: 'set', path: [...authentication, 'pre-shared-secret'], value: 'new' },
      { op: 'delete', path: [...authentication, 'x509'] },
    ])
  })
})

describe('users and RADIUS servers', () => {
  const authentication = L2TP.l2tp['remote-access'].authentication
  const [alice] = parseVpnUsers(authentication)
  const [server] = parseRadiusServers(authentication.radius)

  it('edits a user, and removes both limits together', () => {
    expect(alice).toMatchObject({ password: undefined, staticIp: '*', uploadLimit: '1', isSet: { password: true } })
    expect(
      vpnUsersToOps(['users'], [alice], [{ ...alice, disabled: true, uploadLimit: '', downloadLimit: '' }]),
    ).toEqual([
      { op: 'set', path: ['users', 'alice', 'disable'] },
      { op: 'delete', path: ['users', 'alice', 'rate-limit'] },
    ])
  })

  it('edits a server without its key', () => {
    expect(server).toMatchObject({ name: '192.0.2.9', key: undefined, port: '1645', isSet: { key: true } })
    expect(radiusServersToOps(['servers'], [server], [{ ...server, port: '' }])).toEqual([
      { op: 'delete', path: ['servers', '192.0.2.9', 'port'] },
    ])
  })
})

describe('pools', () => {
  it('edits IPv4 pools', () => {
    const [clients] = parseClientPools(L2TP, 'l2tp')
    expect(clients).toEqual({ name: 'clients', ranges: ['10.0.0.10-10.0.0.20'], nextPool: 'more' })
    expect(clientPoolToOps('l2tp', clients, { ...clients, ranges: ['10.1.0.0/24'], nextPool: '' })).toEqual([
      { op: 'set', path: [...BASE, 'client-ip-pool', 'clients', 'range'], value: '10.1.0.0/24', additive: true },
      { op: 'delete', path: [...BASE, 'client-ip-pool', 'clients', 'range'], value: '10.0.0.10-10.0.0.20' },
      { op: 'delete', path: [...BASE, 'client-ip-pool', 'clients', 'next-pool'] },
    ])
  })

  it('edits IPv6 pools', () => {
    const [six] = parseIpv6ClientPools(L2TP, 'l2tp')
    expect(six.prefixes).toEqual([
      { prefix: '2001:db8::/48', mask: '56' },
      { prefix: '2001:db8:1::/48', mask: '' },
    ])
    expect(ipv6ClientPoolToOps('l2tp', six, { ...six, delegates: [{ prefix: '2001:db8:100::/40', length: '56' }] })).toEqual([
      { op: 'set', path: [...BASE, 'client-ipv6-pool', 'six', 'delegate', '2001:db8:100::/40', 'delegation-prefix'], value: '56' },
    ])
    expect(ipv6ClientPoolToOps('l2tp', six, { ...six, prefixes: [{ ...six.prefixes[0], mask: '' }] })).toEqual([
      { op: 'delete', path: [...BASE, 'client-ipv6-pool', 'six', 'prefix', '2001:db8:1::/48'] },
      { op: 'delete', path: [...BASE, 'client-ipv6-pool', 'six', 'prefix', '2001:db8::/48', 'mask'] },
    ])
  })
})

describe('switching a server on', () => {
  it('queues the first user and the default pool', () => {
    const start = blankAccelPppStart('pptp')
    const user = { ...blankVpnUser(), name: 'alice', password: 'secret' }
    const pool = { ...start.pool, ranges: ['10.0.0.0/24'] }
    expect(accelPppStartToOps('pptp', { ...start, user, pool })).toEqual([
      { op: 'set', path: accelPppPath('pptp', 'default-pool'), value: 'clients' },
      {
        op: 'set',
        path: accelPppPath('pptp', 'authentication', 'local-users', 'username', 'alice', 'password'),
        value: 'secret',
      },
      {
        op: 'set',
        path: accelPppPath('pptp', 'client-ip-pool', 'clients', 'range'),
        value: '10.0.0.0/24',
        additive: true,
      },
    ])
  })

  it('leaves out the user for RADIUS, and the pool if there is none', () => {
    const start = blankAccelPppStart('sstp')
    const ops = accelPppStartToOps('sstp', {
      ...start,
      settings: { ...start.settings, authMode: 'radius' },
      radiusServer: { ...start.radiusServer, name: '192.0.2.9', key: 'secret' },
    })
    expect(ops).toEqual([
      { op: 'set', path: ['vpn', 'sstp', 'authentication', 'mode'], value: 'radius' },
      { op: 'set', path: ['vpn', 'sstp', 'authentication', 'radius', 'server', '192.0.2.9', 'key'], value: 'secret' },
    ])
  })

  it('suggests IPsec for L2TP only', () => {
    expect(blankAccelPppStart('l2tp').settings.ipsec.mode).toBe('pre-shared-secret')
    expect(blankAccelPppStart('pptp').settings.ipsec.mode).toBe('')
  })
})

describe('accelPppProblems', () => {
  const parts = {
    settings: blankAccelPppSettings(),
    users: [blankVpnUser()],
    radiusServers: [],
    pools: [{ name: 'clients', ranges: [], nextPool: '' }],
    ipv6Pools: [],
  }

  it('accepts what VyOS accepts', () => {
    expect(accelPppProblems(parts)).toEqual([])
    expect(accelPppProblems({ ...parts, users: [], settings: { ...parts.settings, authMode: 'noauth' } })).toEqual([])
  })

  it('names everything that is missing', () => {
    const ipsec = { ...parts.settings.ipsec, mode: 'x509' }
    expect(accelPppProblems({ ...parts, settings: { ...parts.settings, ipsec } })).toEqual([
      'Choose a certificate and a CA for IPsec.',
    ])
    expect(accelPppProblems({ ...parts, users: [], pools: [] })).toHaveLength(2)
    const settings = { ...parts.settings, authMode: 'radius', defaultPool: 'gone' }
    const pools = [{ name: 'clients', ranges: [], nextPool: 'gone' }]
    expect(accelPppProblems({ ...parts, settings, pools })).toEqual([
      'Add a RADIUS server, or choose another authentication.',
      "The default pool gone doesn't exist.",
      "Pool clients continues with gone, which doesn't exist.",
    ])
  })
})

describe('PPPoE and IPoE servers', () => {
  const PPPOE = ['service', 'pppoe-server']
  const IPOE = ['service', 'ipoe-server']
  const pppoe = parseAccelPpp(
    {
      'pppoe-server': {
        'gateway-address': '100.64.0.1',
        'pado-delay': { 100: {}, 300: { sessions: '50' } },
        'service-name': ['one', 'two'],
        authentication: { 'any-login': {}, radius: { 'called-sid-format': 'ifname' } },
      },
    },
    'pppoe',
  )
  const ipoe = parseAccelPpp({ 'ipoe-server': { 'gateway-address': ['100.64.0.1/24', '100.64.1.1/24'] } }, 'ipoe')

  it('reads the options that only they have', () => {
    expect(pppoe).toMatchObject({
      enabled: true,
      gatewayAddress: '100.64.0.1',
      gatewayAddresses: [],
      serviceNames: ['one', 'two'],
      anyLogin: true,
      calledId: 'ifname',
      offerDelays: [
        { delay: '100', sessions: '' },
        { delay: '300', sessions: '50' },
      ],
    })
    expect(ipoe).toMatchObject({ gatewayAddress: '', gatewayAddresses: ['100.64.0.1/24', '100.64.1.1/24'] })
    expect(accelPppSettingsToOps('pppoe', pppoe, pppoe)).toEqual([])
    expect(accelPppSettingsToOps('ipoe', ipoe, ipoe)).toEqual([])
  })

  it('changes them', () => {
    const offerDelays = [pppoe.offerDelays[1], { delay: 'disable', sessions: '90' }]
    expect(accelPppSettingsToOps('pppoe', pppoe, { ...pppoe, offerDelays, anyLogin: false, sameUser: 'deny' })).toEqual([
      { op: 'delete', path: [...PPPOE, 'authentication', 'any-login'] },
      { op: 'set', path: [...PPPOE, 'session-control'], value: 'deny' },
      { op: 'delete', path: [...PPPOE, 'pado-delay', '100'] },
      { op: 'set', path: [...PPPOE, 'pado-delay', 'disable', 'sessions'], value: '90' },
    ])
    expect(accelPppSettingsToOps('ipoe', ipoe, { ...ipoe, gatewayAddresses: ['100.64.0.1/24'], leaseTime: '60' })).toEqual([
      { op: 'delete', path: [...IPOE, 'gateway-address'], value: '100.64.1.1/24' },
      { op: 'set', path: [...IPOE, 'lease-time'], value: '60' },
    ])
  })

  it('checks the delays as VyOS does', () => {
    expect(offerDelaysError(pppoe.offerDelays)).toBeUndefined()
    expect(offerDelaysError([{ delay: 'disable', sessions: '' }])).toBeDefined()
    expect(offerDelaysError([{ delay: '1', sessions: '' }, { delay: '2', sessions: '' }])).toBeDefined()
    const disable = { delay: 'disable', sessions: '40' }
    expect(offerDelaysError([pppoe.offerDelays[1], disable])).toBeDefined()
    expect(offerDelaysError([pppoe.offerDelays[1], { ...disable, sessions: '60' }])).toBeUndefined()
  })

  it('starts IPoE with an interface and a device', () => {
    const start = blankAccelPppStart('ipoe')
    const iface = { ...blankAccelInterface(), name: 'eth1', network: '100.64.0.0/24' }
    const device = { ...start.device, mac: '02:00:00:00:00:01' }
    expect(accelPppStartToOps('ipoe', { ...start, iface, device })).toEqual([
      { op: 'set', path: [...IPOE, 'interface', 'eth1', 'client-subnet'], value: '100.64.0.0/24' },
      { op: 'set', path: [...IPOE, 'authentication', 'interface', 'eth1', 'mac', '02:00:00:00:00:01'] },
    ])
  })

  it('names what is missing', () => {
    const parts = { settings: blankAccelPppSettings(), users: [], radiusServers: [], pools: [], ipv6Pools: [] }
    const eth1 = { ...blankAccelInterface(), name: 'eth1' }
    expect(accelPppProblems({ ...parts, interfaces: [], devices: [] })).toEqual([
      'Add an interface.',
      'Add a device, or choose another authentication.',
      'Add a pool with addresses for the clients, or a network to an interface.',
    ])
    const settings = { ...parts.settings, authMode: 'noauth' }
    const network = { ...eth1, network: '100.64.0.0/24' }
    expect(accelPppProblems({ ...parts, settings, interfaces: [network], devices: [] })).toEqual([])
    expect(accelPppProblems({ ...parts, settings, interfaces: [{ ...network, luaFunction: 'name' }], devices: [] })).toEqual([
      'The Lua function of eth1 needs a Lua file and RADIUS.',
    ])
    const pools = [{ name: 'clients', ranges: ['100.64.0.0/24'], nextPool: '' }]
    expect(accelPppProblems({ ...parts, pools, interfaces: [eth1], settings: { ...parts.settings, anyLogin: true } })).toEqual([])
  })
})
