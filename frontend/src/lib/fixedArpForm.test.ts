import { expect, it } from 'vitest'
import {
  arpWarning,
  fixedArpToOps,
  neighborProxyToOps,
  parseFixedArp,
  parseNeighborProxies,
} from './fixedArpForm'

const PROTOCOLS = {
  static: {
    arp: {
      interface: {
        eth1: { address: { '192.0.2.10': { mac: '02:00:00:00:00:10', description: 'NAS' }, '192.0.2.9': { mac: '02:00:00:00:00:09' } } },
        eth2: { address: { '198.51.100.5': { mac: '02:00:00:00:00:05' } } },
        // VyOS keeps this node.
        eth3: {},
      },
    },
    'neighbor-proxy': { arp: { '192.0.2.60': { interface: 'eth1' } }, nd: { '2001:db8::60': { interface: ['eth1', 'eth2'] } } },
  },
}
const arp = (...rest: string[]) => ['protocols', 'static', 'arp', 'interface', ...rest]

it('reads the entries and queues only what changes', () => {
  const entries = parseFixedArp(PROTOCOLS)
  expect(entries.map(({ address, interface: iface }) => `${address} ${iface}`)).toEqual([
    '192.0.2.9 eth1',
    '192.0.2.10 eth1',
    '198.51.100.5 eth2',
  ])
  for (const entry of entries) expect(fixedArpToOps(entry, entry)).toEqual([])
  expect(fixedArpToOps(entries[1], { ...entries[1], mac: '02:00:00:00:00:11', description: '' })).toEqual([
    { op: 'set', path: arp('eth1', 'address', '192.0.2.10', 'mac'), value: '02:00:00:00:00:11' },
    { op: 'delete', path: arp('eth1', 'address', '192.0.2.10', 'description') },
  ])
})

it('warns about the addresses that must stay reachable', () => {
  const access = {
    client: '192.0.2.50',
    clientGateways: ['192.0.2.9'],
    gateways: ['203.0.113.1'],
    host: '192.0.2.8',
    incomplete: false,
  }
  expect(arpWarning(' 192.0.2.50', access)).toMatch(/your own device/)
  expect(arpWarning('203.0.113.1', access)).toMatch(/gateway of the default route/)
  expect(arpWarning('192.0.2.8', access)).toMatch(/This app runs at/)
  expect(arpWarning('192.0.2.9', access)).toMatch(/reaches your own device through this address/)
  expect(arpWarning('192.0.2.51', access)).toBeUndefined()
  expect(arpWarning('192.0.2.51', { ...access, incomplete: true })).toMatch(/not known whether your access/)
  expect(arpWarning('192.0.2.', { ...access, incomplete: true })).toBeUndefined()
  expect(arpWarning('', { ...access, client: '' })).toBeUndefined()
})

it('puts proxies of both families in their place', () => {
  const proxies = parseNeighborProxies(PROTOCOLS)
  for (const proxy of proxies) expect(neighborProxyToOps(proxy, proxy)).toEqual([])
  expect(neighborProxyToOps(undefined, { address: '2001:db8::61', interfaces: ['eth1'] })).toEqual([
    { op: 'set', path: ['protocols', 'static', 'neighbor-proxy', 'nd', '2001:db8::61', 'interface'], value: 'eth1', additive: true },
  ])
  expect(neighborProxyToOps(proxies[0], { ...proxies[0], interfaces: ['eth2'] })).toEqual([
    { op: 'set', path: ['protocols', 'static', 'neighbor-proxy', 'arp', '192.0.2.60', 'interface'], value: 'eth2', additive: true },
    { op: 'delete', path: ['protocols', 'static', 'neighbor-proxy', 'arp', '192.0.2.60', 'interface'], value: 'eth1' },
  ])
})
