import { expect, it } from 'vitest'
import { MASK_PLACEHOLDER } from './masking'
import { largestMtu, missingFields, showsOption, tunnelErrors, tunnelFormat, tunnelPath, type TunnelValues } from './tunnelForm'

const PATH = tunnelPath('tun0')
const values = (changed: Partial<TunnelValues>): TunnelValues => ({ ...tunnelFormat.blank, ...changed })
const ENDS = { source: '192.0.2.1', remote: '192.0.2.2' }
const found = (errors: object) => Object.fromEntries(Object.entries(errors).filter(([, error]) => error))

/** Every option of a tunnel that is not in the shared ones. */
const NODE = {
  encapsulation: 'gretap',
  'source-address': '192.0.2.1',
  'source-interface': 'eth0',
  remote: '192.0.2.2',
  'enable-multicast': {},
  'disable-link-detect': {},
  parameters: {
    ip: { key: MASK_PLACEHOLDER, ttl: '0', tos: '20', 'no-pmtu-discovery': {}, 'ignore-df': {} },
    ipv6: { hoplimit: '9', tclass: '0x1c', flowlabel: 'inherit', encaplimit: 'none' },
    erspan: { version: '2', index: '3', 'hw-id': '4', direction: 'ingress' },
  },
  '6rd-prefix': '2001:db8::/32',
  '6rd-relay-prefix': '192.0.2.0/24',
}

it('reads every option, and never the masked key', () => {
  const tunnel = tunnelFormat.parse(NODE)
  expect(tunnel).toMatchObject({
    kind: 'gretap',
    sourceInterface: 'eth0',
    multicast: true,
    noLinkDetect: true,
    ttl: '0',
    encapLimit: 'none',
    erspanHardwareId: '4',
    relayPrefix6rd: '192.0.2.0/24',
    isSet: { key: true },
  })
  expect(JSON.stringify(tunnel)).not.toContain(MASK_PLACEHOLDER)
  expect(tunnelFormat.toOps(PATH, tunnel, tunnel)).toEqual([])
  const cleared = tunnelFormat.toOps(PATH, tunnel, values({ key: null }))
  expect(cleared).toHaveLength(21)
  expect(cleared.every(({ op }) => op === 'delete')).toBe(true)
})

it('queues a new tunnel', () => {
  expect(tunnelFormat.toOps(PATH, undefined, values({ kind: 'gre', ...ENDS, key: '7', mtu: '1472' }))).toEqual([
    { op: 'set', path: [...PATH, 'encapsulation'], value: 'gre' },
    { op: 'set', path: [...PATH, 'source-address'], value: '192.0.2.1' },
    { op: 'set', path: [...PATH, 'remote'], value: '192.0.2.2' },
    { op: 'set', path: [...PATH, 'parameters', 'ip', 'key'], value: '7' },
    { op: 'set', path: [...PATH, 'mtu'], value: '1472' },
  ])
})

it.each<[string, Partial<TunnelValues>, string[]]>([
  ['nothing', {}, ['kind', 'source', 'remote']],
  ['GRE without another side', { kind: 'gre', source: '192.0.2.1' }, []],
  ['GRE from any address', { kind: 'gre', source: '0.0.0.0', remote: '192.0.2.2' }, ['key']],
  ['SIT from any address', { kind: 'sit', source: '0.0.0.0', remote: '192.0.2.2' }, []],
  ['an interface as the source', { kind: 'ipip', sourceInterface: 'eth0', remote: '192.0.2.2' }, []],
  ['ERSPAN', { kind: 'erspan', ...ENDS, erspanVersion: '2' }, ['key', 'erspanDirection']],
  ['ERSPAN with a masked key', { kind: 'erspan', ...ENDS, isSet: { key: true } }, []],
  ['a removed key', { kind: 'erspan', ...ENDS, key: null, isSet: { key: true } }, ['key']],
])('knows what is missing: %s', (_, changed, fields) => {
  expect(Object.keys(found(missingFields(values(changed))))).toEqual(fields)
})

it.each<[string, Partial<TunnelValues>, string[]]>([
  ['a normal tunnel', { kind: 'gre', ...ENDS, key: '4294967295', tos: '99', ttl: '255' }, []],
  ['the wrong family', { kind: 'ip6gre', ...ENDS }, ['source', 'remote']],
  ['IPv6 ends', { kind: 'ip6gre', source: '2001:db8::1', remote: '2001:db8::2', trafficClass: '1c' }, []],
  ['an interface where VyOS rejects it', { kind: 'sit', ...ENDS, sourceInterface: 'eth0' }, ['sourceInterface']],
  ['a key where VyOS rejects it', { kind: 'ipip', ...ENDS, isSet: { key: true } }, ['key']],
  ['a key that VyOS ignores', { kind: 'ip6ip6', isSet: { key: true } }, []],
  ['a key that is no octal number', { kind: 'gre', ...ENDS, key: '08' }, ['key']],
  ['a packet size without a lifetime of 0', { kind: 'gre', ...ENDS, noPmtuDiscovery: true }, ['ttl']],
  ['a packet size over IPv6', { kind: 'ip6gretap', noPmtuDiscovery: true, ttl: '0' }, ['noPmtuDiscovery']],
  ['splitting', { kind: 'gretap', ...ENDS, noPmtuDiscovery: true, ttl: '0', ignoreDf: true }, []],
  ['splitting alone', { kind: 'gretap', ...ENDS, ignoreDf: true }, ['ignoreDf']],
  ['splitting with GRE', { kind: 'gre', ...ENDS, noPmtuDiscovery: true, ttl: '0', ignoreDf: true }, ['ignoreDf']],
  ['options of version 2', { kind: 'erspan', erspanHardwareId: '1', erspanDirection: 'egress' }, ['erspanHardwareId', 'erspanDirection']],
  ['numbers', { kind: 'ipip6', hopLimit: '256', trafficClass: 'inherit', flowLabel: 'x', encapLimit: '-1' }, ['hopLimit', 'trafficClass', 'flowLabel', 'encapLimit']],
])('checks %s', (_, changed, fields) => {
  expect(Object.keys(found(tunnelErrors(values(changed), [])))).toEqual(fields)
})

it('finds another tunnel between the same ends', () => {
  const other = { ...values({ kind: 'gre', ...ENDS }), name: 'tun1' }
  const errorOf = (changed: Partial<TunnelValues>, others = [other]) => tunnelErrors(values(changed), others).remote
  expect(errorOf({ kind: 'gre', ...ENDS })).toBe('tun1 already connects the same two ends. Give one of them a key.')
  expect(errorOf({ kind: 'gre', ...ENDS, key: '1' })).toBeUndefined()
  expect(errorOf({ kind: 'ipip', ...ENDS })).toBeUndefined()
  expect(errorOf({ kind: 'gre', ...ENDS, remote: '192.0.2.3' })).toBeUndefined()
  expect(errorOf({}, [{ ...values({}), name: 'tun1' }])).toBeUndefined()
})

it('shows the options of a kind, and others only while they have a value', () => {
  expect(showsOption(values({ kind: 'sit' }), 'sourceInterface')).toBe(false)
  expect(showsOption(values({ kind: 'sit', sourceInterface: 'eth0' }), 'sourceInterface')).toBe(true)
  expect(showsOption(values({ kind: 'sit', isSet: { key: true } }), 'key')).toBe(true)
  expect(showsOption(values({ kind: 'sit', isSet: { key: true }, key: null }), 'key')).toBe(false)
  expect(showsOption(values({ kind: 'gre' }), 'hopLimit')).toBe(false)
  expect(showsOption(values({ kind: 'ip6gre' }), 'hopLimit')).toBe(true)
})

it('knows the largest MTU', () => {
  expect(largestMtu(values({}))).toBeUndefined()
  expect(largestMtu(values({ kind: 'sit' }))).toBe(1480)
  expect(largestMtu(values({ kind: 'gre' }))).toBe(1476)
  expect(largestMtu(values({ kind: 'gre', key: '1' }))).toBe(1472)
})
