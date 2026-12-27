import { expect, it } from 'vitest'
import {
  BLANK_NDP_PROXY_INTERFACE,
  ndpProxyInterfaceToOps,
  ndpProxySettingsToOps,
  parseNdpProxy,
  parseNdpProxyInterfaces,
} from './serviceNdpProxyForm'

const PATH = ['service', 'ndp-proxy']
const ETH0 = [...PATH, 'interface', 'eth0']
const NODE = {
  'route-refresh': '20000',
  interface: {
    eth0: {
      'enable-router-bit': {},
      prefix: { '2001:db8::/64': { mode: 'interface', interface: 'eth1' }, '2001:db8:1::1': { disable: {} } },
    },
  },
}

it('reads the settings and interfaces', () => {
  expect(parseNdpProxy({ 'route-refresh': '20000' })).toEqual({ enabled: false, routeRefresh: '20000' })
  expect(parseNdpProxy(NODE)).toEqual({ enabled: true, routeRefresh: '20000' })
  expect(parseNdpProxyInterfaces(NODE)).toEqual([
    {
      ...BLANK_NDP_PROXY_INTERFACE,
      name: 'eth0',
      enableRouterBit: true,
      prefixes: [
        { prefix: '2001:db8::/64', mode: 'interface', interface: 'eth1', disabled: false },
        { prefix: '2001:db8:1::1', mode: '', interface: '', disabled: true },
      ],
    },
  ])
})

it('queues the differences', () => {
  expect(ndpProxySettingsToOps({ routeRefresh: '20000' }, { routeRefresh: '' })).toEqual([
    { op: 'delete', path: [...PATH, 'route-refresh'] },
  ])
  const [before] = parseNdpProxyInterfaces(NODE)
  expect(ndpProxyInterfaceToOps('eth0', before, before)).toEqual([])
  const after = { ...before, ttl: '20000', prefixes: [{ ...before.prefixes[0], mode: 'auto' }] }
  expect(ndpProxyInterfaceToOps('eth0', before, after)).toEqual([
    { op: 'set', path: [...ETH0, 'ttl'], value: '20000' },
    { op: 'delete', path: [...ETH0, 'prefix', '2001:db8:1::1'] },
    { op: 'set', path: [...ETH0, 'prefix', '2001:db8::/64', 'mode'], value: 'auto' },
    { op: 'delete', path: [...ETH0, 'prefix', '2001:db8::/64', 'interface'] },
  ])
})

it('adds an interface with its prefixes in one go', () => {
  const prefixes = [{ prefix: '2001:db8::/64', mode: '', interface: '', disabled: false }]
  expect(ndpProxyInterfaceToOps('eth0', undefined, { ...BLANK_NDP_PROXY_INTERFACE, prefixes })).toEqual([
    { op: 'set', path: ETH0 },
    { op: 'set', path: [...ETH0, 'prefix', '2001:db8::/64'] },
  ])
})
