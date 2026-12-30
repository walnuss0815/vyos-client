import { describe, expect, it } from 'vitest'
import {
  bgpPeerToOps,
  canBeReflectorClient,
  blankBgpPeer,
  blankBgpPeerFamily,
  familyHas,
  filtersOf,
  isInternalAs,
  neighborNameError,
  parseBgp,
  parseBgpPeers,
  PEER_FAMILIES,
  peerPasswordError,
  remoteAsError,
  restartsSession,
  ROUTER_PROTOCOLS,
  unfilteredFamilies,
  type BgpPeer,
  type BgpPeerKind,
  type BgpPeerValues,
} from './bgpForm'
import { applyOp, get } from './queuedRows'

const VRF = ['vrf', 'name', 'blue', 'protocols']
const PEER = ['protocols', 'bgp', 'neighbor', '192.0.2.2']
const parse = (neighbor: Record<string, unknown>) => parseBgpPeers({ bgp: { neighbor } }, 'neighbor')
const toOps = (name: string, before: BgpPeer | undefined, after: BgpPeerValues, kind: BgpPeerKind = 'neighbor') =>
  bgpPeerToOps(ROUTER_PROTOCOLS, kind, name, before, after)

const FAMILY = {
  'route-map': { import: 'IN', export: 'OUT' },
  'prefix-list': { import: 'IN', export: 'OUT' },
  'filter-list': { import: 'IN', export: 'OUT' },
  'distribute-list': { import: '10', export: '20' },
  'unsuppress-map': 'MORE',
  capability: { orf: { 'prefix-list': { send: {}, receive: {} } } },
  'soft-reconfiguration': { inbound: {} },
  'nexthop-self': { force: {} },
  'attribute-unchanged': { 'as-path': {}, med: {}, 'next-hop': {} },
  'as-override': {},
  'allowas-in': { number: '2' },
  'remove-private-as': { all: {} },
  'maximum-prefix': '100',
  'maximum-prefix-out': '50',
  weight: '10',
  'default-originate': { 'route-map': 'DEFAULT' },
  'conditionally-advertise': { 'advertise-map': 'A', 'exist-map': 'B', 'non-exist-map': 'C' },
  'disable-send-community': { standard: {}, extended: {} },
  'route-reflector-client': {},
  'route-server-client': {},
  'addpath-tx-all': {},
  'addpath-tx-per-as': {},
}

const GROUP = {
  'remote-as': '64513',
  description: 'All',
  shutdown: {},
  passive: {},
  'update-source': 'dum0',
  port: '1179',
  'ebgp-multihop': '3',
  'ttl-security': { hops: '1' },
  'disable-connected-check': {},
  bfd: { profile: 'FAST', 'check-control-plane-failure': {}, strict: { 'hold-time': '30' } },
  'graceful-restart': 'restart-helper',
  solo: {},
  capability: { dynamic: {}, 'extended-nexthop': {}, 'software-version': {} },
  'override-capability': {},
  'disable-capability-negotiation': {},
  'path-attribute': { discard: ['26', '100'], 'treat-as-withdraw': '21' },
  'local-as': { '64599': { 'no-prepend': { 'replace-as': {} } } },
  'local-role': { customer: { strict: {} } },
  'address-family': {
    'ipv4-unicast': FAMILY,
    'ipv6-unicast': { ...FAMILY, 'nexthop-local': { unchanged: {} } },
    'ipv4-labeled-unicast': FAMILY,
    'ipv6-labeled-unicast': FAMILY,
    'ipv4-vpn': FAMILY,
    'ipv6-vpn': FAMILY,
    'l2vpn-evpn': FAMILY,
    'link-state': {},
  },
}

const NEIGHBOR = {
  ...GROUP,
  'peer-group': 'UP',
  interface: { 'source-interface': 'eth1' },
  timers: { keepalive: '10', holdtime: '30', connect: '5' },
  'advertisement-interval': '3',
  'enforce-first-as': {},
  'strict-capability-match': {},
  'address-family': {
    ...GROUP['address-family'],
    'ipv4-flowspec': FAMILY,
    'ipv6-flowspec': FAMILY,
    'ipv4-multicast': FAMILY,
    'ipv6-multicast': FAMILY,
  },
}

describe('what the forms need to know about BGP', () => {
  it('tells an empty process from none', () => {
    expect(parseBgp({ bgp: { 'system-as': '64512' } })).toMatchObject({ enabled: true, systemAs: '64512' })
    expect(parseBgp({ bgp: {} }).enabled).toBe(true)
    expect(parseBgp(null).enabled).toBe(false)
  })

  it('checks the remote AS', () => {
    for (const value of ['', '1', '4294967294', 'external', 'internal', 'auto']) expect(remoteAsError(value)).toBeUndefined()
    for (const value of ['0', '4294967295', 'x']) expect(remoteAsError(value)).toMatch(/^Enter a number/)
  })

  it('tells interfaces from networks and names of hosts', () => {
    for (const name of ['', '192.0.2.2', '2001:db8::2', 'eth1', 'eth1.10', 'bond0.10.20', 'enp0s3', 'pod-my_net', 'lo']) {
      expect(neighborNameError(name)).toBeUndefined()
    }
    for (const name of ['192.0.2.2/32', '192.0.2', '2001:db8::2/128', 'router.example.com', 'r1.lan', 'eth 1']) {
      expect(neighborNameError(name)).toMatch(/^Enter an address/)
    }
  })

  it('checks the password', () => {
    expect(['', 'se!cret'].map(peerPasswordError)).toEqual([undefined, undefined])
    for (const password of ['my secret', "it's", 'a"b', 'a!!b']) expect(peerPasswordError(password)).toMatch(/^Can't contain/)
  })
})

describe('every option of a peer', () => {
  it.each([
    ['neighbor', '192.0.2.2', NEIGHBOR, ROUTER_PROTOCOLS],
    ['neighbor', '192.0.2.2', NEIGHBOR, VRF],
    ['peer-group', 'UP', GROUP, VRF],
    ['neighbor', 'eth1', { interface: { v6only: { 'remote-as': 'external' } } }, VRF],
    ['neighbor', 'eth1', { interface: { 'remote-as': 'external', 'peer-group': 'UP' } }, VRF],
  ] as const)('is read, queued and removed for the %s %s', (kind, name, config, root) => {
    const [peer] = parseBgpPeers({ bgp: { [kind]: { [name]: config } } }, kind)
    expect(bgpPeerToOps([...root], kind, name, peer, peer)).toEqual([])

    const added = bgpPeerToOps([...root], kind, name, undefined, peer)
    expect(added.every(({ path }) => root.every((key, i) => path[i] === key))).toBe(true)
    const tree = added.reduce(applyOp, undefined)
    expect(get(tree, [...root, 'bgp', kind, name])).toEqual(config)

    const removed = bgpPeerToOps([...root], kind, name, peer, blankBgpPeer()).reduce(applyOp, tree)
    const left = get(removed, [...root, 'bgp', kind, name])
    expect(JSON.stringify(left)).not.toMatch(/bfd|ttl|local|timers|path-attribute|unicast|":"/)
  })

  it('stays as it is if a node is empty or the form does not know it', () => {
    const peers = parse({
      '192.0.2.2': {
        'remote-as': '64513',
        bfd: {},
        'ttl-security': {},
        'local-as': {},
        future: { option: '1' },
        'address-family': {
          'ipv4-unicast': { 'attribute-unchanged': {}, 'soft-reconfiguration': {}, 'nexthop-self': {}, future: '1' },
          'l2vpn-evpn': {},
        },
      },
      eth1: { interface: { v6only: {}, 'remote-as': 'external' } },
    })
    for (const peer of peers) expect(toOps(peer.name, peer, peer)).toEqual([])
  })
})

describe('peers', () => {
  it('reads a neighbor', () => {
    const [peer] = parse({
      '192.0.2.2': {
        'remote-as': '64513',
        password: '••••',
        passive: {},
        'address-family': { 'ipv4-unicast': {}, 'ipv6-unicast': { 'maximum-prefix': '9', 'soft-reconfiguration': {} } },
      },
    })
    expect(peer).toMatchObject({
      name: '192.0.2.2',
      remoteAs: '64513',
      hasPassword: true,
      password: undefined,
      passive: true,
      shutdown: false,
      ipv4: { ...blankBgpPeerFamily(), active: true },
      ipv6: { ...blankBgpPeerFamily(), active: true, maximumPrefix: '9' },
    })
  })

  it('adds a neighbor that exchanges routes', () => {
    const after = { ...blankBgpPeer(), remoteAs: '64513', password: 'secret', ipv4: { ...blankBgpPeerFamily(), active: true } }
    expect(toOps('192.0.2.2', undefined, after)).toEqual([
      { op: 'set', path: [...PEER, 'remote-as'], value: '64513' },
      { op: 'set', path: [...PEER, 'password'], value: 'secret' },
      { op: 'set', path: [...PEER, 'address-family', 'ipv4-unicast'] },
    ])
  })

  it('adds a group without any options', () => {
    expect(toOps('UP', undefined, blankBgpPeer(), 'peer-group')).toEqual([
      { op: 'set', path: ['protocols', 'bgp', 'peer-group', 'UP'] },
    ])
  })

  it('keeps exchanging routes when the last option goes', () => {
    const [before] = parse({ '192.0.2.2': { 'address-family': { 'ipv4-unicast': { 'nexthop-self': { force: {} } } } } })
    const family = ['address-family', 'ipv4-unicast']
    expect(toOps('192.0.2.2', before, { ...before, ipv4: { ...before.ipv4, nexthopSelf: false } })).toEqual([
      { op: 'delete', path: [...PEER, ...family, 'nexthop-self'] },
    ])
    expect(toOps('192.0.2.2', before, { ...before, ipv4: { ...before.ipv4, active: false } })).toEqual([
      { op: 'delete', path: [...PEER, ...family] },
    ])
  })

  it('leaves no empty node that VyOS rejects', () => {
    const [before] = parse({
      '192.0.2.2': {
        'ttl-security': { hops: '1' },
        interface: { 'source-interface': 'eth1' },
        'address-family': { 'ipv4-unicast': { 'conditionally-advertise': { 'advertise-map': 'A', 'exist-map': 'B' } } },
      },
    })
    const ipv4 = { ...before.ipv4, advertiseMap: '', existMap: '' }
    expect(toOps('192.0.2.2', before, { ...before, ttlSecurity: '', sourceInterface: '', ipv4 })).toEqual([
      { op: 'delete', path: [...PEER, 'ttl-security'] },
      { op: 'delete', path: [...PEER, 'interface'] },
      { op: 'delete', path: [...PEER, 'address-family', 'ipv4-unicast', 'conditionally-advertise'] },
    ])
  })

  it('replaces the own AS number and its options', () => {
    const [before] = parse({ '192.0.2.2': { 'local-as': { '64599': { 'no-prepend': { 'replace-as': {} } } } } })
    const path = [...PEER, 'local-as']
    expect(toOps('192.0.2.2', before, { ...before, localAsMode: 'no-prepend' })).toEqual([
      { op: 'delete', path: [...path, '64599', 'no-prepend'] },
      { op: 'set', path: [...path, '64599', 'no-prepend'] },
    ])
    expect(toOps('192.0.2.2', before, { ...before, localAs: '64598', localAsMode: '' })).toEqual([
      { op: 'delete', path },
      { op: 'set', path: [...path, '64598'] },
    ])
    expect(toOps('192.0.2.2', before, { ...before, localAs: '' })).toEqual([{ op: 'delete', path }])
  })

  it('puts the AS and group of an interface neighbor where VyOS wants them', () => {
    const path = ['protocols', 'bgp', 'neighbor', 'eth1', 'interface']
    expect(toOps('eth1', undefined, { ...blankBgpPeer(), peerGroup: 'UP' })).toEqual([
      { op: 'set', path: [...path, 'peer-group'], value: 'UP' },
    ])
    const [v6only] = parse({ eth1: { interface: { v6only: { 'remote-as': '64513' } } } })
    expect(v6only).toMatchObject({ remoteAs: '64513', v6only: true })
    expect(toOps('eth1', v6only, { ...v6only, remoteAs: '64514' })).toEqual([
      { op: 'set', path: [...path, 'v6only', 'remote-as'], value: '64514' },
    ])
    expect(toOps('eth1', v6only, { ...v6only, v6only: false })).toEqual([
      { op: 'delete', path: [...path, 'v6only'] },
      { op: 'set', path: [...path, 'remote-as'], value: '64513' },
    ])
    const [both] = parse({ eth1: { interface: { 'remote-as': '64513' } } })
    expect(toOps('eth1', both, { ...both, v6only: true })).toEqual([
      { op: 'delete', path },
      { op: 'set', path: [...path, 'v6only', 'remote-as'], value: '64513' },
    ])
  })
})

describe('what the settings of a neighbor mean', () => {
  it('knows the own AS', () => {
    expect(['64512', 'internal', '64513', 'external', 'auto', ''].map((as) => isInternalAs(as, '64512'))).toEqual([
      true,
      true,
      false,
      false,
      undefined,
      undefined,
    ])
  })

  it('knows who can be a route reflector client', () => {
    const ases = ['64512', 'internal', '', '64513', 'external', 'auto']
    expect(ases.map((as) => canBeReflectorClient(as, '64512'))).toEqual([true, true, true, false, false, false])
  })

  it('finds the directions without a filter, also with those of the group', () => {
    const family = (changed = {}) => ({ ...blankBgpPeerFamily(), active: true, ...changed })
    const peer = { ...blankBgpPeer(), ipv4: family({ prefixListIn: 'OWN' }) }
    const group = { ...blankBgpPeer(), ipv4: family({ prefixListIn: 'GROUP', routeMapOut: 'OUT' }), ipv6: family() }
    expect(filtersOf(peer.ipv4, group.ipv4)).toEqual({ in: ['OWN'], out: ['OUT'] })
    expect(unfilteredFamilies(peer, undefined, false)).toEqual([{ label: 'IPv4', in: false, out: true }])
    expect(unfilteredFamilies(peer, group, false)).toEqual([{ label: 'IPv6', in: true, out: true }])
    expect(unfilteredFamilies(blankBgpPeer(), undefined, true)).toEqual([])
  })

  it('knows which changes restart the session', () => {
    const [before] = parse({ '192.0.2.2': { 'remote-as': '64513', 'address-family': { 'ipv4-unicast': {} } } })
    expect(restartsSession(before, { ...before, description: 'x', keepalive: '5', holdtime: '15' })).toBe(false)
    expect(restartsSession(before, { ...before, ipv4: { ...before.ipv4, routeMapIn: 'IN' } })).toBe(false)
    expect(restartsSession(before, { ...before, password: 'new' })).toBe(true)
    const withIpv6 = { ...before, ipv6: { ...before.ipv6, active: true } }
    expect(restartsSession(before, withIpv6)).toBe(true)
    expect(restartsSession(before, withIpv6, withIpv6)).toBe(false)
  })
})

describe('the rare address families', () => {
  // As listed by VyOS below `neighbor * address-family`.
  it.each([
    ['ipv4-vpn', ['orfSend', 'defaultOriginate', 'nexthopLocalUnchanged']],
    ['ipv6-vpn', ['orfSend', 'defaultOriginate']],
    ['ipv4-labeled-unicast', ['nexthopLocalUnchanged']],
    ['ipv6-labeled-unicast', []],
    ['ipv4-multicast', ['nexthopLocalUnchanged']],
    ['ipv6-multicast', ['orfSend']],
    ['l2vpn-evpn', ['orfSend', 'defaultOriginate', 'nexthopLocalUnchanged', 'prefixListIn', 'maximumPrefix']],
    ['ipv4-flowspec', ['orfSend', 'defaultOriginate', 'nexthopLocalUnchanged', 'nexthopSelf', 'maximumPrefix']],
    ['link-state', ['orfSend', 'defaultOriginate', 'nexthopLocalUnchanged', 'nexthopSelf', 'prefixListIn', 'maximumPrefix']],
  ] as const)('%s lacks some options', (node, missing) => {
    const family = PEER_FAMILIES.find((other) => other.node === node)!
    const options = ['orfSend', 'defaultOriginate', 'nexthopLocalUnchanged', 'nexthopSelf', 'prefixListIn', 'maximumPrefix'] as const
    expect(options.filter((option) => !familyHas(family, option))).toEqual(missing)
  })

  it('count as routes without a filter only if they are normal ones with labels', () => {
    const active = { ...blankBgpPeerFamily(), active: true }
    const peer = { ...blankBgpPeer(), evpn: active, ipv4Vpn: active, ipv4Labeled: active }
    expect(unfilteredFamilies(peer, undefined, false)).toEqual([{ label: 'IPv4 labeled', in: true, out: true }])
    expect(restartsSession(blankBgpPeer(), peer)).toBe(true)
  })

  it('all need a filter if the settings require one', () => {
    const active = { ...blankBgpPeerFamily(), active: true }
    const peer = { ...blankBgpPeer(), evpn: { ...active, routeMapIn: 'IN' }, ipv4Flowspec: active, linkState: active }
    expect(unfilteredFamilies(peer, undefined, true)).toEqual([
      { label: 'EVPN', in: false, out: true },
      { label: 'IPv4 flowspec', in: true, out: true },
    ])
  })
})
