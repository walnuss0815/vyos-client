import { describe, expect, it } from 'vitest'
import {
  blankInterfaceOptions,
  dhcpDefaultRoute,
  dhcpTextError,
  eui64Error,
  interfaceIdError,
  interfaceOptionOps,
  mirrorError,
  mssError,
  mtuIpv6Error,
  networksIn,
  nextPart,
  partError,
  partsOf,
  parseInterfaceOptions,
} from './interfaceOptions'

const PATH = ['interfaces', 'wireguard', 'wg0']
const NODE = {
  address: '10.10.0.1/24',
  description: 'x',
  disable: {},
  vrf: 'red',
  mtu: '1400',
  ip: {
    'adjust-mss': 'clamp-mss-to-pmtu',
    'arp-cache-timeout': '40',
    'source-validation': 'loose',
    'disable-forwarding': {},
    'enable-directed-broadcast': {},
    'disable-arp-filter': {},
    'enable-arp-accept': {},
    'enable-arp-announce': {},
    'enable-arp-ignore': {},
    'enable-proxy-arp': {},
    'proxy-arp-pvlan': {},
  },
  ipv6: {
    'adjust-mss': '1300',
    'base-reachable-time': '40',
    'accept-dad': '2',
    'dup-addr-detect-transmits': '3',
    'source-validation': 'strict',
    'disable-forwarding': {},
    address: { autoconf: {}, 'interface-identifier': '::1', eui64: '2001:db8::/64', 'no-default-link-local': {} },
  },
  mirror: { ingress: 'eth1', egress: 'eth2' },
  redirect: 'eth3',
  'dhcp-options': {
    'client-id': 'customer 1',
    'vendor-class-id': 'aa:bb:cc',
    'user-class': 'x',
    'host-name': 'gw',
    'default-route-distance': '5',
    'no-default-route': {},
    mtu: {},
    reject: '192.0.2.1',
  },
  'dhcpv6-options': {
    duid: '00:01',
    'rapid-commit': {},
    temporary: {},
    'parameters-only': {},
    'no-request-dns': {},
    'no-request-domain-name': {},
    'no-release': {},
    pd: { '0': { length: '56', interface: { eth1: { 'sla-id': '5', address: '1' } } } },
  },
}

/** The leaves of a node as paths with their value. */
function leaves(node: unknown, path: string[] = []): string[] {
  const entries = typeof node === 'object' ? Object.entries(node as object) : []
  return entries.length === 0
    ? [[...path, ...(typeof node === 'string' ? [node] : [])].join(' ')]
    : entries.flatMap(([key, value]) => leaves(value, [...path, key]))
}

describe('interface options', () => {
  it('reads and writes every option', () => {
    const options = parseInterfaceOptions(NODE)
    const ops = interfaceOptionOps(PATH, blankInterfaceOptions, options)
    expect(ops.every(({ op }) => op === 'set')).toBe(true)
    expect(ops.map(({ path, value }) => [...path.slice(3), ...(value ? [value] : [])].join(' ')).sort()).toEqual(
      leaves(NODE).sort(),
    )
    expect(interfaceOptionOps(PATH, options, { ...options })).toEqual([])
  })

  it('leaves no empty mirror behind, because VyOS then rejects a redirect', () => {
    const before = { ...blankInterfaceOptions, mirrorIngress: 'eth1' }
    expect(interfaceOptionOps(PATH, before, { ...before, mirrorIngress: '', redirect: 'eth2' })).toEqual([
      { op: 'set', path: [...PATH, 'redirect'], value: 'eth2' },
      { op: 'delete', path: [...PATH, 'mirror'] },
    ])
  })
})

describe('prefix delegation', () => {
  const PD = [...PATH, 'dhcpv6-options', 'pd']
  const network = (name: string, part = '', address = '') => ({ name, part, address })
  const options = parseInterfaceOptions({
    'dhcpv6-options': { pd: { '0': { interface: { eth1: { 'sla-id': '5' }, eth2: {} } }, '1': { length: '60' } } },
  })

  it('changes networks one by one', () => {
    expect(options.prefixRequests).toEqual([
      { id: '0', length: '', networks: [network('eth1', '5'), network('eth2')] },
      { id: '1', length: '60', networks: [] },
    ])
    const changed = {
      ...options,
      prefixRequests: [{ id: '0', length: '56', networks: [network('eth1', '6'), network('eth3')] }],
    }
    expect(interfaceOptionOps(PATH, options, changed)).toEqual([
      { op: 'delete', path: [...PD, '1'] },
      { op: 'set', path: [...PD, '0', 'length'], value: '56' },
      { op: 'delete', path: [...PD, '0', 'interface', 'eth2'] },
      { op: 'set', path: [...PD, '0', 'interface', 'eth1', 'sla-id'], value: '6' },
      { op: 'set', path: [...PD, '0', 'interface', 'eth3'] },
    ])
  })

  it('knows the parts, also those that VyOS gives by the order of the names', () => {
    expect(partsOf([network('eth10'), network('eth2'), network('br0', '7')])).toEqual([2, 1, 7])
    expect(nextPart([network('eth1', '0'), network('eth2', '2')])).toBe('1')
    expect(partError([network('eth1'), network('eth2', '0')], 1)).toBe('eth1 already gets this part.')
    expect(partError([network('eth1', '0'), network('eth2', '1')], 1)).toBeUndefined()
    expect(partError([network('eth1', '65536')], 0)).toMatch(/0 to 65535/)
    expect(['56', '64', '', '48'].map(networksIn)).toEqual([256, 1, 1, 65536])
  })
})

it('knows the default route from DHCP', () => {
  const dhcp = { ...blankInterfaceOptions, addresses: ['dhcp'] }
  expect(dhcpDefaultRoute(dhcp)).toBe(dhcpDefaultRoute({ ...dhcp, dhcpRouteDistance: '210' }))
  expect(dhcpDefaultRoute(dhcp)).not.toBe(dhcpDefaultRoute({ ...dhcp, dhcpRouteDistance: '5' }))
  expect(dhcpDefaultRoute(dhcp)).not.toBe(dhcpDefaultRoute({ ...dhcp, vrf: 'red' }))
  for (const none of [{ addresses: ['dhcpv6'] }, { disabled: true }, { dhcpNoDefaultRoute: true }]) {
    expect(dhcpDefaultRoute({ ...dhcp, ...none })).toBeUndefined()
  }
})

describe('checks', () => {
  it('accepts what VyOS accepts', () => {
    for (const mss of ['', '536', '65535', 'clamp-mss-to-pmtu']) expect(mssError(mss)).toBeUndefined()
    for (const mss of ['535', 'auto']) expect(mssError(mss)).toMatch(/536 to 65535/)
    expect(eui64Error('2001:db8::/64')).toBeUndefined()
    for (const prefix of ['2001:db8::/48', '2001:db8::1/64', '10.0.0.0/64']) expect(eui64Error(prefix)).toBeTruthy()
    for (const id of ['', '::1', '::a:b:c:d']) expect(interfaceIdError(id)).toBeUndefined()
    for (const id of ['1', '::', '::1:2:3:4:5', '::12345']) expect(interfaceIdError(id)).toBeTruthy()
    for (const text of ['', 'my client_1.x', '01:aB:03']) expect(dhcpTextError(text)).toBeUndefined()
    for (const text of ['a|b', '01:02', 'käse']) expect(dhcpTextError(text)).toBeTruthy()
    expect(mirrorError('eth1', 'wg0')).toBeUndefined()
    expect(mirrorError('wg0', 'wg0')).toMatch(/another interface/)
  })

  it('needs an MTU of 1280 for IPv6, which is on by default', () => {
    const small = { ...blankInterfaceOptions, mtu: '1200' }
    expect(mtuIpv6Error({ ...small, mtu: '1280' })).toBeUndefined()
    expect(mtuIpv6Error({ ...small, mtu: '' })).toBeUndefined()
    expect(mtuIpv6Error(small)).toMatch(/link-local/)
    expect(mtuIpv6Error({ ...small, noLinkLocal: true, addresses: ['10.0.0.1/24'] })).toBeUndefined()
    expect(mtuIpv6Error({ ...small, noLinkLocal: true, addresses: ['fd00::1/64'] })).toMatch(/remove the ipv6/i)
  })
})
