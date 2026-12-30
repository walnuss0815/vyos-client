import { describe, expect, it } from 'vitest'
import {
  checkRoutes,
  describeGateway,
  failoverRouteToOps,
  newGateway,
  parseFailoverRoutes,
  unroutedTargets,
  withTargets,
  type FailoverGateway,
} from './failoverRouteForm'
import { parseStaticRoutes } from './staticRouteForm'

const PROTOCOLS = {
  failover: {
    route: {
      '0.0.0.0/0': {
        'next-hop': {
          '192.0.2.1': { interface: 'eth0', check: { target: { '192.0.2.1': {} } } },
          '100.64.0.1': {
            interface: 'pppoe0',
            metric: '3',
            onlink: {},
            // VyOS ignores the port here, but accepts it.
            check: { target: { '1.1.1.1': { vrf: 'red' }, '9.9.9.9': {} }, policy: 'all-available', port: '80', timeout: '5' },
          },
        },
        'dhcp-interface': { eth1: { metric: '2', check: { target: { '8.8.8.8': { interface: 'eth2' } }, type: 'icmp' } } },
      },
    },
  },
}
const BASE = ['vrf', 'name', 'red', 'protocols']
const PATH = [...BASE, 'failover', 'route', '0.0.0.0/0']
const [{ gateways }] = parseFailoverRoutes(PROTOCOLS)

it('reads all gateways in the order in which VyOS uses them', () => {
  expect(gateways.map(describeGateway)).toEqual([
    '192.0.2.1 on eth0, ping 192.0.2.1',
    'DHCP gateway on eth1, ping 8.8.8.8',
    '100.64.0.1 on pppoe0, ping 1.1.1.1 and 9.9.9.9',
  ])
  expect(describeGateway({ ...gateways[1], type: 'tcp', port: '53' })).toBe('DHCP gateway on eth1, TCP port 53 of 8.8.8.8')
  expect(parseFailoverRoutes(null)).toEqual([])
})

describe('failoverRouteToOps', () => {
  const toOps = (after: FailoverGateway[], before = gateways) => failoverRouteToOps(BASE, '0.0.0.0/0', before, after)

  it('queues nothing for an unchanged route', () => {
    expect(toOps(gateways)).toEqual([])
  })

  it('creates a route', () => {
    const after = [
      { ...newGateway([]), via: '192.0.2.1 ', interface: 'eth0', targets: withTargets([], ['1.1.1.1']) },
      { ...newGateway([]), source: 'dhcp-interface' as const, via: 'eth1', metric: '', type: 'tcp', port: '443', targets: withTargets([], ['8.8.8.8']) },
    ]
    expect(toOps(after, [])).toEqual([
      { op: 'set', path: [...PATH, 'next-hop', '192.0.2.1', 'interface'], value: 'eth0' },
      { op: 'set', path: [...PATH, 'next-hop', '192.0.2.1', 'metric'], value: '1' },
      { op: 'set', path: [...PATH, 'next-hop', '192.0.2.1', 'check', 'target', '1.1.1.1'] },
      { op: 'set', path: [...PATH, 'dhcp-interface', 'eth1', 'check', 'type'], value: 'tcp' },
      { op: 'set', path: [...PATH, 'dhcp-interface', 'eth1', 'check', 'port'], value: '443' },
      { op: 'set', path: [...PATH, 'dhcp-interface', 'eth1', 'check', 'target', '8.8.8.8'] },
    ])
  })

  it('changes targets and removes a gateway', () => {
    const [first, second, third] = gateways
    const targets = withTargets(third.targets, ['9.9.9.9', '149.112.112.112'])
    expect(toOps([first, { ...third, onlink: false, targets }])).toEqual([
      { op: 'delete', path: [...PATH, 'next-hop', '100.64.0.1', 'onlink'] },
      { op: 'delete', path: [...PATH, 'next-hop', '100.64.0.1', 'check', 'target', '1.1.1.1'] },
      { op: 'set', path: [...PATH, 'next-hop', '100.64.0.1', 'check', 'target', '149.112.112.112'] },
      { op: 'delete', path: [...PATH, 'dhcp-interface', second.via] },
    ])
  })
})

it('gives a new gateway the next order, but not that of static routes', () => {
  expect(newGateway([]).metric).toBe('1')
  expect(newGateway(gateways).metric).toBe('4')
  expect(newGateway([{ ...gateways[0], metric: '19' }]).metric).toBe('21')
  expect(newGateway([{ ...gateways[0], metric: '255' }]).metric).toBe('255')
})

describe('unroutedTargets', () => {
  const gateway = (via: string, target: string, changed: Partial<FailoverGateway> = {}): FailoverGateway => ({
    ...newGateway([]),
    via,
    interface: 'eth0',
    targets: withTargets([], [target]),
    ...changed,
  })
  const find = (list: FailoverGateway[], routes: object = {}, destination = '0.0.0.0/0') =>
    unroutedTargets({
      base: ['protocols'],
      destination,
      gateways: list,
      staticRoutes: parseStaticRoutes({ static: { route: routes } }, 'ipv4'),
      networks: { eth0: ['192.0.2.2/24'], eth1: ['198.51.100.2/24'] },
    })
  const path = (target: string, ...rest: string[]) => ['protocols', 'static', 'route', `${target}/32`, ...rest]
  const dhcp = { source: 'dhcp-interface', interface: '' } as const

  it('offers a route over the gateway', () => {
    expect(find([gateway('192.0.2.1', '1.1.1.1'), gateway('eth1', '8.8.8.8', dhcp)])).toEqual([
      { gateway: '192.0.2.1', target: '1.1.1.1', op: { op: 'set', path: path('1.1.1.1', 'next-hop', '192.0.2.1', 'interface'), value: 'eth0' } },
      { gateway: 'the DHCP gateway on eth1', target: '8.8.8.8', op: { op: 'set', path: path('8.8.8.8', 'dhcp-interface'), value: 'eth1', additive: true } },
    ])
  })

  it.each([
    ['the gateway itself', gateway('203.0.113.1', '203.0.113.1')],
    ['a neighbor', gateway('192.0.2.1', '192.0.2.77')],
    ['ARP', gateway('192.0.2.1', '1.1.1.1', { type: 'arp' })],
    ['PPPoE', gateway('192.0.2.1', '1.1.1.1', { interface: 'pppoe0' })],
    ['another interface', gateway('192.0.2.1', '1.1.1.1', { targets: [{ address: '1.1.1.1', interface: 'eth5', vrf: '' }] })],
    ['an unfinished gateway', gateway('', '1.1.1.1')],
  ])('has nothing to say about %s', (_, entry) => {
    expect(find([entry])).toEqual([])
  })

  it('needs a route for TCP over PPPoE too, because it follows the normal routes', () => {
    const [{ op }] = find([gateway('192.0.2.1', '1.1.1.1', { interface: 'pppoe0', type: 'tcp', port: '443' })])
    expect(op).toEqual({ op: 'set', path: path('1.1.1.1', 'interface', 'pppoe0') })
  })

  it('knows the static routes that lead there', () => {
    const over = (via: string) => ({ 'next-hop': { [via]: {} } })
    const entry = gateway('192.0.2.1', '1.1.1.1')
    expect(find([entry], { '1.1.1.1/32': over('192.0.2.1') })).toEqual([])
    expect(find([entry], { '1.1.0.0/16': over('192.0.2.1') })).toEqual([])
    expect(find([gateway('eth1', '1.1.1.1', dhcp)], { '1.1.1.1/32': { 'dhcp-interface': 'eth1' } })).toEqual([])
    // The failover route replaces the one to the same destination.
    expect(find([entry], { '0.0.0.0/0': over('192.0.2.1') })).toHaveLength(1)
    expect(find([entry], { '0.0.0.0/0': over('192.0.2.1') }, '10.0.0.0/8')).toEqual([])
  })

  it('offers no second way to the same target', () => {
    const second = gateway('198.51.100.1', '1.1.1.1', { interface: 'eth1' })
    expect(find([gateway('192.0.2.1', '1.1.1.1'), second])[1]).toEqual({
      gateway: '198.51.100.1',
      target: '1.1.1.1',
      problem: expect.stringContaining('a different address for each gateway'),
    })
  })

  it('points to the static route that leads another way, such as over the last gateway', () => {
    const old = { 'next-hop': { '192.0.2.1': { interface: 'eth0' } } }
    const [{ op, problem }] = find([gateway('192.0.2.9', '1.1.1.1')], { '1.1.1.1/32': old })
    expect(op).toBeUndefined()
    expect(problem).toMatch(/^The static route 1\.1\.1\.1\/32 leads .* than over 192\.0\.2\.9/)
  })

  it('offers no route over a gateway outside of the network, because VyOS never uses it', () => {
    const outside = (changed = {}) => gateway('100.64.0.1', '1.1.1.1', { onlink: true, ...changed })
    const [{ op, problem }] = find([outside()])
    expect(op).toBeUndefined()
    expect(problem).toMatch(/one to 100\.64\.0\.1\/32 over the interface eth0/)
    expect(find([outside()], { '1.1.1.1/32': { 'next-hop': { '100.64.0.1': {} } } })).toEqual([])
    expect(find([gateway('192.0.2.1', '1.1.1.1', { onlink: true })])[0].op).toBeDefined()
    expect(find([outside({ interface: 'pppoe0', type: 'tcp', port: '443' })])[0].op).toBeDefined()
  })
})

it('finds the static routes that only the checks of a route need', () => {
  const route = (destination: string, target: string) => ({
    destination,
    gateways: [{ ...newGateway([]), via: '192.0.2.1', interface: 'eth0', targets: withTargets([], [target]) }],
  })
  const over = (via: string) => ({ 'next-hop': { [via]: {} } })
  const staticRoutes = parseStaticRoutes(
    { static: { route: { '1.1.1.1/32': over('192.0.2.1'), '8.8.8.8/32': over('198.51.100.1'), '10.0.0.0/8': over('192.0.2.1') } } },
    'ipv4',
  )
  const own = route('0.0.0.0/0', '1.1.1.1')
  expect(checkRoutes(own, [own], staticRoutes)).toEqual(['1.1.1.1/32'])
  expect(checkRoutes(own, [own, route('10.0.0.0/8', '1.1.1.1')], staticRoutes)).toEqual([])
  expect(checkRoutes(route('0.0.0.0/0', '8.8.8.8'), [], staticRoutes)).toEqual([])
})
