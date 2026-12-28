import { describe, expect, it } from 'vitest'
import {
  loginErrors,
  mruError,
  pppoeDefaultRoute,
  pppoeFormat,
  pppoePath,
  pppoeState,
  sourceError,
  sourceWarnings,
} from './pppoeForm'
import type { NetworkInterface } from './vyosApi'

const PATH = pppoePath('pppoe0')
const { blank, parse, toOps } = pppoeFormat

const NODE = {
  description: 'Fiber',
  disable: {},
  address: 'dhcpv6',
  'source-interface': 'eth0.7',
  authentication: { username: 'me@isp', password: '••••••••' },
  mtu: '1480',
  mru: '1400',
  'no-peer-dns': {},
  'no-default-route': {},
  'default-route-distance': '20',
  'connect-on-demand': {},
  'idle-timeout': '600',
  holdoff: '5',
  'service-name': 'fast',
  'access-concentrator': 'ac-1',
  'host-uniq': '0a0b',
  'local-address': '192.0.2.1',
  'remote-address': '192.0.2.2',
  vrf: 'red',
}

describe('pppoeFormat', () => {
  it('reads every option, but not the password', () => {
    const values = parse(NODE)
    expect(values).toMatchObject({
      source: 'eth0.7',
      username: 'me@isp',
      password: undefined,
      isSet: { password: true },
      addresses: ['dhcpv6'],
    })
    const ops = toOps(PATH, undefined, { ...values, password: 'new' })
    const paths = ops.map(({ path, value }) => [...path.slice(3), ...(value ? [value] : [])].join(' ')).sort()
    const expected = Object.entries(NODE).flatMap(([key, value]) =>
      key === 'authentication'
        ? ['authentication username me@isp', 'authentication password new']
        : [typeof value === 'string' ? `${key} ${value}` : key],
    )
    expect(paths).toEqual(expected.sort())
    expect(toOps(PATH, values, { ...values })).toEqual([])
  })

  it('leaves no empty nodes that VyOS rejects or misunderstands', () => {
    const before = parse({ authentication: NODE.authentication, ipv6: { address: { autoconf: {} } } })
    expect(toOps(PATH, before, { ...before, username: '', password: null, autoconf: false })).toEqual([
      { op: 'delete', path: [...PATH, 'ipv6'] },
      { op: 'delete', path: [...PATH, 'authentication'] },
    ])
  })
})

describe('checks', () => {
  it('needs both or none of user name and password', () => {
    expect(loginErrors(blank)).toEqual({})
    expect(loginErrors({ ...blank, username: 'me' }).password).toBeTruthy()
    expect(loginErrors({ ...blank, password: 'x' }).username).toBeTruthy()
    const saved = parse(NODE)
    expect(loginErrors(saved)).toEqual({})
    expect(loginErrors({ ...saved, username: '' }).username).toBeTruthy()
    expect(loginErrors({ ...saved, password: null }).password).toBeTruthy()
    expect(loginErrors({ ...saved, username: '', password: null })).toEqual({})
  })

  it('needs an MRU up to the MTU', () => {
    expect(mruError({ ...blank, mru: '1492' })).toBeUndefined()
    expect(mruError({ ...blank, mru: '1500' })).toMatch(/1492/)
    expect(mruError({ ...blank, mru: '1500', mtu: '1500' })).toBeUndefined()
  })

  it('knows what else uses the interface', () => {
    const interfaces = {
      ethernet: { eth0: { address: 'dhcp', vif: { '7': {} } } },
      bridge: { br0: { member: { interface: { eth2: {} } } } },
      bonding: { bond0: { member: { interface: 'eth3' } } },
      pppoe: { pppoe0: { 'source-interface': 'eth0.7' } },
    }
    expect(sourceError('eth0', interfaces)).toBeUndefined()
    expect(sourceError('eth2', interfaces)).toMatch(/member of br0/)
    expect(sourceError('eth3', interfaces)).toMatch(/member of bond0/)
    expect(sourceError('pppoe0', interfaces)).toMatch(/choose a port/i)
    expect(sourceWarnings('pppoe0', 'eth0.7', interfaces)).toEqual([])
    expect(sourceWarnings('pppoe1', 'eth0.7', interfaces)).toEqual([expect.stringMatching(/^pppoe0 also connects/)])
    expect(sourceWarnings('pppoe1', 'eth0', interfaces)).toEqual([expect.stringMatching(/own \(dhcp\)/)])
  })

  it('knows the default route', () => {
    expect(pppoeDefaultRoute(blank)).toBe(pppoeDefaultRoute({ ...blank, routeDistance: '1' }))
    expect(pppoeDefaultRoute(blank)).not.toBe(pppoeDefaultRoute({ ...blank, routeDistance: '2' }))
    expect(pppoeDefaultRoute({ ...blank, noDefaultRoute: true })).toBeUndefined()
  })
})

it('tells the state from the live interface', () => {
  const iface = (...addresses: string[]): NetworkInterface => ({
    name: 'pppoe0',
    mtu: 1492,
    operState: 'unknown',
    adminState: 'up',
    addresses: addresses.map((address) => ({ family: 'inet', address, prefixLen: 32, scope: 'global' })),
  })
  const onDemand = { ...blank, onDemand: true }
  expect(pppoeState(blank, undefined)).toBe('down')
  expect(pppoeState(blank, iface())).toBe('connecting')
  expect(pppoeState(blank, iface('198.51.100.7'))).toBe('connected')
  expect(pppoeState(onDemand, iface('10.64.64.64'))).toBe('waiting')
  expect(pppoeState(onDemand, iface('198.51.100.7'))).toBe('connected')
})
