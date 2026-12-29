import { expect, it } from 'vitest'
import { parseSystemIp, systemIpToOps, usesSystemIp } from './systemIpForm'

const SYSTEM = {
  ip: {
    'disable-forwarding': {},
    protocol: { bgp: { 'route-map': 'IN' } },
    'import-table': { 100: { distance: '20', 'route-map': 'IN' } },
    tcp: { mss: { probing: 'force' } },
  },
  ipv6: { 'strict-dad': {}, neighbor: { 'table-size': '1024' } },
  frr: { snmp: { bgpd: {} }, profile: 'datacenter' },
}

it('reads the options of IPv4, IPv6 and the routing service', () => {
  expect(parseSystemIp(SYSTEM)).toMatchObject({
    ipv4: { noForwarding: true, protocols: [{ protocol: 'bgp', routeMap: 'IN' }] },
    importTables: [{ table: '100', distance: '20', routeMap: 'IN' }],
    mssProbing: 'force',
    strictDad: true,
    neighborTableSize: '1024',
    frrSnmp: ['bgpd'],
    frrProfile: 'datacenter',
  })
})

it('queues what differs', () => {
  const before = parseSystemIp(SYSTEM)
  expect(systemIpToOps(before, before)).toEqual([])
  expect(
    systemIpToOps(before, {
      ...before,
      hashPorts: true,
      ipv4: { ...before.ipv4, noForwarding: false, protocols: [] },
      ipv6: { ...before.ipv6, noDefaultNextHop: true },
      importTables: [{ table: '100', distance: '', routeMap: 'IN' }],
      frrSnmp: [],
    }),
  ).toEqual([
    { op: 'set', path: ['system', 'ip', 'multipath', 'layer4-hashing'] },
    { op: 'delete', path: ['system', 'ip', 'disable-forwarding'] },
    { op: 'delete', path: ['system', 'ip', 'protocol', 'bgp'] },
    { op: 'set', path: ['system', 'ipv6', 'nht', 'no-resolve-via-default'] },
    { op: 'delete', path: ['system', 'ip', 'import-table', '100', 'distance'] },
    { op: 'delete', path: ['system', 'frr', 'snmp'] },
  ])
})

it('takes empty nodes for unused', () => {
  expect(usesSystemIp({ ip: { arp: {}, protocol: {} }, frr: {} })).toBe(false)
  expect(usesSystemIp(SYSTEM)).toBe(true)
})
