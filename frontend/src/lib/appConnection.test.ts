import { describe, expect, it } from 'vitest'
import { appConnection, canAffectAccess, type AccessRule } from './appConnection'
import type { RulesetRef } from './firewallParse'
import type { VrrpGroup } from './haVrrpForm'

const INTERFACES = {
  ethernet: { eth0: {}, eth1: { vif: { '20': {} } }, eth3: {} },
  wireguard: { wg0: {} },
  pppoe: { pppoe0: { 'source-interface': 'eth0' } },
  bridge: { br1: { member: { interface: { vxlan1: {} } } } },
}
const groupsOf = (groups: object) => ({ group: { 'interface-group': groups } })
const FIREWALL = groupsOf({
  LAN: { interface: ['eth1', 'eth3'] },
  WAN: { interface: 'eth0' },
  ALL: { include: ['LAN'] },
  LOOP: { interface: 'eth0', include: 'LOOP' },
  ANY: { interface: 'eth*' },
})
/** A user in a network of the router, at one of its addresses, and the app on the router. */
const SOURCE = {
  access: {
    client: '192.0.2.7',
    clientInterface: 'eth3' as string | undefined,
    clientGateways: [] as string[],
    apiReach: 'local' as 'local' | 'link' | 'routed' | undefined,
    apiPort: 443 as number | undefined,
    appPort: 8443 as number | undefined,
  },
  location: { hostname: '192.0.2.1', port: '8443', protocol: 'https:' },
  namedInterface: 'eth3' as string | undefined,
  interfaces: INTERFACES as unknown,
  movesInterfaces: false,
  firewalls: [FIREWALL] as unknown[],
  https: [null] as unknown[],
  vrrpGroups: [] as Pick<VrrpGroup, 'name' | 'interface' | 'disabled' | 'addresses' | 'excludedAddresses'>[] | undefined,
  vrrpSyncGroups: [] as { members: string[] }[],
}
type Changes = Partial<Omit<typeof SOURCE, 'access' | 'location'>> & {
  access?: Partial<(typeof SOURCE)['access']>
  location?: Partial<(typeof SOURCE)['location']>
}
const connect = ({ access, location, ...changes }: Changes = {}) =>
  appConnection({ ...SOURCE, ...changes, access: { ...SOURCE.access, ...access }, location: { ...SOURCE.location, ...location } })

describe('the interface that the user comes in through', () => {
  it.each<[string, string, boolean]>([
    ['', '', true],
    ['any', '', true],
    ['eth3', '', true],
    ['eth1', '', false],
    ['eth*', '', true],
    ['wg*', '', false],
    // The interface of a VRRP group on eth3.
    ['eth3v10v4', '', true],
    ['eth30', '', false],
    // All but one is more than can be told apart.
    ['!eth3', '', true],
    ['!eth1', '', true],
    ['', 'LAN', true],
    ['', 'WAN', false],
    ['', 'ALL', true],
    ['', 'LOOP', false],
    ['', 'ANY', true],
    ['', '!LAN', true],
    // Not in the configuration, such as while it loads.
    ['', 'GONE', true],
  ])('a rule for "%s" and the group "%s"', (name, group, matches) => {
    expect(connect().comesThrough(name, group)).toBe(matches)
    // Without an interface, every rule can be the one.
    expect(connect({ access: { clientInterface: undefined } }).comesThrough(name, group)).toBe(true)
  })

  it('also is the one with the address of the address bar, which another way can lead to', () => {
    expect(connect({ namedInterface: 'eth1' }).comesThrough('eth1', '')).toBe(true)
    expect(connect({ namedInterface: 'eth1' }).comesThrough('eth0', '')).toBe(false)
  })

  it('counts a group with its members on the router and in the queue', () => {
    const queued = groupsOf({ LAN: { interface: ['eth1', 'eth3'] }, WAN: { interface: ['eth0', 'eth3'] } })
    const before = groupsOf({ LAN: { interface: 'eth1' }, WAN: { interface: 'eth0' } })
    expect(connect({ firewalls: [before, before] }).comesThrough('', 'WAN')).toBe(false)
    expect(connect({ firewalls: [before, queued] }).comesThrough('', 'WAN')).toBe(true)
    expect(connect({ firewalls: [queued, before] }).comesThrough('', 'WAN')).toBe(true)
  })

  it('knows a group that is only in the queue', () => {
    const queued = groupsOf({ NEW: { interface: 'eth0' } })
    expect(connect({ firewalls: [null, queued] }).comesThrough('', 'NEW')).toBe(false)
  })

  it('is not certain while the interfaces are unknown', () => {
    const unknown = connect({ interfaces: undefined })
    expect(unknown.comesThrough('eth0', '')).toBe(true)
    expect(unknown.isDirect).toBe(false)
    expect(asks(SSH, { interfaces: undefined })).toBe(true)
  })

  it('is not certain while an interface moves into a bridge or VRF in the queue', () => {
    expect(connect({ movesInterfaces: true }).comesThrough('eth0', '')).toBe(true)
  })
})

const rule = (
  values: Partial<Omit<AccessRule, 'source' | 'destination'>> & { from?: string; to?: string; toGroup?: string },
): AccessRule => ({
  action: 'accept',
  protocol: '',
  state: [],
  inboundInterface: '',
  inboundInterfaceGroup: '',
  outboundInterface: '',
  outboundInterfaceGroup: '',
  addSourceTo: '',
  addDestinationTo: '',
  ...values,
  source: { port: values.from ?? '', portGroup: '' },
  destination: { port: values.to ?? '', portGroup: values.toGroup ?? '' },
})
type Rule = Parameters<typeof rule>[0]
const INPUT: RulesetRef = { family: 'ipv4', kind: 'base', id: 'input' }
const INPUT6: RulesetRef = { ...INPUT, family: 'ipv6' }
const asks = (values: Rule, changes?: Changes, ref = INPUT) => canAffectAccess(rule(values), ref, connect(changes))

const PING: Rule = { protocol: 'icmp' }
const SSH: Rule = { protocol: 'tcp', to: '22' }
const DNS: Rule = { protocol: 'udp', to: '53' }
const VRRP: Rule = { protocol: 'vrrp' }
const BGP: Rule = { protocol: 'tcp', to: '179' }

describe('a firewall rule', () => {
  it.each<[string, Rule]>([
    ['for everything', {}],
    ['for the interface', { inboundInterface: 'eth3' }],
    ['for tcp', { protocol: 'tcp' }],
    ['for the port of the app', { protocol: 'tcp', to: '8443', inboundInterface: 'eth3' }],
    ['for a range with it', { protocol: 'tcp_udp', to: '22,8000-9000' }],
    ['for all ports but others', { protocol: 'tcp', to: '!22' }],
    ['for a port group', { protocol: 'tcp', toGroup: 'WEB' }],
    ['for a service that the app does not know', { protocol: 'tcp', to: 'pcsync-https' }],
    ['for all but such a service', { protocol: 'tcp', to: '!pcsync-https,8443' }],
    ['for all but udp', { protocol: '!udp' }],
    ['for known connections', { state: ['established', 'related'], inboundInterface: 'eth1' }],
    ['that jumps', { action: 'jump', protocol: 'udp', inboundInterface: 'eth1' }],
    ['for the loopback interface, where the app reaches VyOS', { inboundInterface: 'lo' }],
    ['for all but the loopback interface', { inboundInterface: '!lo', protocol: 'tcp', to: '443' }],
    ['for the API of VyOS', { protocol: 'tcp', to: '443' }],
    ['for IPsec, which can carry the user through the same interface', { protocol: 'esp' }],
    ['for IKE', { protocol: 'udp', to: '500,4500' }],
    ['for DHCP, which gives the user the address', { protocol: 'udp', to: '67' }],
    ['for the DHCP of the router on that interface', { protocol: 'udp', to: '68', from: '67', inboundInterface: 'eth3' }],
    // Port knocking, or a list of blocked addresses.
    ['that puts addresses into a group for others', { ...SSH, addSourceTo: 'KNOCKED' }],
    ['that does so with the destination', { ...PING, addDestinationTo: 'KNOCKED' }],
    ['for the ports that browsers use', { protocol: 'tcp', from: '1024-49151', to: '8443' }],
    ['for answers to other high ports', { protocol: 'tcp', from: '8443', to: '32768-49999' }],
  ])('%s asks', (_, values) => {
    expect(asks(values)).toBe(true)
  })

  it.each<[string, Rule]>([
    ['ping', PING],
    ['VRRP', VRRP],
    ['VRRP by its number', { protocol: '112' }],
    ['OSPF', { protocol: 'ospf' }],
    ['BGP', { protocol: 'tcp', to: '179' }],
    ['another interface', { inboundInterface: 'eth1' }],
    ['a group of other interfaces', { inboundInterfaceGroup: 'WAN' }],
    ['another port', SSH],
    ['DNS', DNS],
    ['DHCP on another interface', { protocol: 'udp', to: '67', inboundInterface: 'eth1' }],
    ['all but tcp, on another interface', { protocol: '!tcp', inboundInterface: 'eth1' }],
    ['answers from another port', { protocol: 'tcp', from: '25' }],
  ])('for %s asks nothing if the user is next to the router', (_, values) => {
    expect(asks(values)).toBe(false)
  })

  it.each<[string, Rule]>([
    ['MAC address, packet mark or time, which AccessRule leaves out', { protocol: 'tcp', to: '8443' }],
    ['state new', { protocol: 'tcp', to: '8443', state: ['new'] }],
    ['state invalid', { state: ['invalid'] }],
  ])('with a condition like %s is judged by the rest', (_, values) => {
    expect(asks(values)).toBe(true)
  })

  it('asks for answers in output by the port that they come from', () => {
    const output: RulesetRef = { ...INPUT, id: 'output' }
    expect(asks({ protocol: 'tcp', from: '8443' }, {}, output)).toBe(true)
    expect(asks({ protocol: 'tcp', to: '1024-65535' }, {}, output)).toBe(true)
    expect(asks({ protocol: 'tcp', to: '25' }, {}, output)).toBe(false)
    expect(asks({ outboundInterface: 'eth0' }, {}, output)).toBe(false)
  })
})

describe('if the user is behind another router', () => {
  const routed: Changes = { access: { clientGateways: ['192.0.2.254'] } }

  it.each<[string, Rule]>([
    ['OSPF', { protocol: 'ospf', inboundInterface: 'eth1' }],
    ['OSPF by its number', { protocol: '89' }],
    ['BGP, whose neighbor can be anywhere', { protocol: 'tcp', to: '179', inboundInterface: 'eth1' }],
    ['answers of BGP', { protocol: 'tcp', from: '179' }],
    ['RIP', { protocol: 'udp', to: '520' }],
    ['Babel', { protocol: 'udp', to: '6696' }],
    ['LDP', { protocol: 'tcp_udp', to: '646' }],
    ['BFD', { protocol: 'udp', to: '3784,3785,4784' }],
    ['VRRP, which can give the gateway its address', VRRP],
    ['ICMP, which tells how big packets may be', PING],
    ['GRE, which can carry the session of a routing protocol', { protocol: 'gre' }],
    ['WireGuard, for the same reason', { protocol: 'udp', to: '51820', inboundInterface: 'eth1' }],
  ])('a rule for %s asks', (_, values) => {
    expect(asks(values, routed)).toBe(true)
    // There, the backend doesn't know the gateway.
    expect(asks(values, { access: { client: '2001:db8::7' } })).toBe(true)
    expect(asks(values, { access: { apiReach: 'routed' } })).toBe(true)
  })

  it('counts a route over PPPoE, which has no gateway either', () => {
    const ppp = { access: { clientInterface: 'pppoe0', clientGateways: [] as string[] } }
    expect(asks({ protocol: 'ospf' }, ppp)).toBe(true)
    expect(asks(BGP, ppp)).toBe(true)
    expect(asks(SSH, ppp)).toBe(false)
  })

  it('a rule for another service still asks nothing', () => {
    expect(asks(SSH, routed)).toBe(false)
    expect(asks(DNS, routed)).toBe(false)
  })
})

describe('the connection between the app and VyOS', () => {
  const API: Rule = { protocol: 'tcp', to: '443', inboundInterface: 'eth1' }

  it('counts on every interface if the app is not on the router, or that is not known', () => {
    expect(asks(API)).toBe(false)
    for (const apiReach of ['link', 'routed', undefined] as const) expect(asks(API, { access: { apiReach } })).toBe(true)
    expect(asks({ inboundInterfaceGroup: 'WAN' }, { access: { apiReach: 'link' } })).toBe(true)
    expect(asks({ inboundInterface: 'pod-web' }, { access: { apiReach: 'link' } })).toBe(true)
  })

  it('has the port of the URL, and of the configuration before and after the commit', () => {
    const other: Rule = { protocol: 'tcp', to: '4443' }
    expect(asks(other)).toBe(false)
    expect(asks(other, { access: { apiPort: 4443 } })).toBe(true)
    expect(asks(other, { access: { apiPort: undefined } })).toBe(true)
    expect(asks(other, { https: [{ port: '4443' }, null] })).toBe(true)
    expect(asks(other, { https: [null, { port: '4443' }] })).toBe(true)
    expect(asks(other, { https: [undefined, undefined] })).toBe(true)
  })
})

describe('what else the access needs', () => {
  it('is every rule if the way of the user is not known, or a tunnel', () => {
    for (const access of [
      { client: '', clientInterface: undefined },
      { clientInterface: undefined },
      { clientInterface: 'wg0' },
      // A bridge over a tunnel.
      { clientInterface: 'br1' },
    ]) {
      for (const values of [SSH, DNS, PING, VRRP]) expect(asks(values, { access })).toBe(true)
    }
    expect(asks(SSH, { access: { clientInterface: 'eth1.20' } })).toBe(false)
  })

  it('is neighbor discovery and the prefix of the provider for IPv6', () => {
    const icmp: Rule = { protocol: 'ipv6-icmp', inboundInterface: 'eth0' }
    const prefix: Rule = { protocol: 'udp', to: '546', inboundInterface: 'eth0' }
    const access = { client: '2001:db8::7' }
    for (const values of [icmp, prefix]) {
      expect(asks(values, { access }, INPUT6)).toBe(true)
      expect(asks(values, {}, INPUT6)).toBe(false)
      // The app can reach VyOS over IPv6.
      expect(asks(values, { access: { apiReach: 'link' } }, INPUT6)).toBe(true)
    }
    expect(asks({ protocol: 'tcp', to: '8443' }, {}, INPUT6)).toBe(false)
  })

  it('is VRRP if the address of the address bar can be a virtual one', () => {
    const vrrpGroups = [
      { name: 'A', interface: 'eth3', disabled: false, addresses: [{ address: '192.0.2.1/24', interface: '' }], excludedAddresses: [] },
      { name: 'B', interface: 'eth1', disabled: false, addresses: [{ address: '198.51.100.1/24', interface: '' }], excludedAddresses: [] },
    ]
    expect(asks(VRRP, { vrrpGroups })).toBe(true)
    expect(asks({ ...VRRP, inboundInterface: 'eth1' }, { vrrpGroups })).toBe(false)
    expect(asks(VRRP, { vrrpGroups, location: { hostname: '192.0.2.2' } })).toBe(false)
    expect(asks(VRRP, { vrrpGroups, location: { hostname: 'router.example.net' } })).toBe(true)
    expect(asks(VRRP, { vrrpGroups: undefined })).toBe(true)
    // The group of eth1 changes state with that of eth3.
    const vrrpSyncGroups = [{ members: ['A', 'B'] }]
    expect(asks({ ...VRRP, inboundInterface: 'eth1' }, { vrrpGroups, vrrpSyncGroups })).toBe(true)
    expect(asks({ ...VRRP, inboundInterface: 'eth1' }, { vrrpGroups, vrrpSyncGroups: [{ members: ['B', 'C'] }] })).toBe(false)
  })

  it('is DNS if the address bar has a name', () => {
    expect(asks(DNS, { location: { hostname: 'router.example.net' } })).toBe(true)
  })

  it('is DNS and DHCP on every interface if the app can be on another machine', () => {
    const dhcp: Rule = { protocol: 'udp', to: '67', inboundInterface: 'eth1' }
    const dns: Rule = { ...DNS, inboundInterface: 'eth1' }
    for (const apiReach of ['link', 'routed', undefined] as const) {
      for (const values of [dhcp, dns]) expect(asks(values, { access: { apiReach } })).toBe(true)
    }
    for (const values of [dhcp, dns]) expect(asks(values)).toBe(false)
  })

  it('is the port that the app listens on, also if NAT leads another one there', () => {
    const location = { port: '' }
    expect(asks({ protocol: 'tcp', to: '8443' }, { location })).toBe(true)
    expect(asks({ protocol: 'tcp', to: '8080' }, { location })).toBe(false)
    // http://192.0.2.1/
    const http = { location: { port: '', protocol: 'http:' } }
    expect(asks({ protocol: 'tcp', to: '80' }, http)).toBe(true)
  })

  it('is all bridged traffic, such as ARP', () => {
    expect(asks(PING, {}, { ...INPUT, family: 'bridge' })).toBe(true)
  })
})
