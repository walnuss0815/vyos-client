import { describe, expect, it } from 'vitest'
import { conntrackSyncToOps, parseConntrackSync } from './haConntrackSyncForm'

const PATH = ['service', 'conntrack-sync']
const NODE = {
  'accept-protocol': ['tcp', 'udp'],
  'disable-external-cache': {},
  'expect-sync': 'ftp',
  'failover-mechanism': { vrrp: { 'sync-group': 'INTERNAL' } },
  'ignore-address': '198.51.100.1',
  interface: { eth1: { peer: '192.0.2.2', port: '3781' }, eth2: {} },
  'listen-address': '192.0.2.1',
  'mcast-group': '225.0.0.51',
  'purge-timeout': '120',
}

describe('parseConntrackSync', () => {
  it('reads the settings, and leaves out what has its default value', () => {
    expect(parseConntrackSync(NODE)).toEqual({
      enabled: true,
      syncGroup: 'INTERNAL',
      interfaces: [
        { name: 'eth1', peer: '192.0.2.2', port: '3781' },
        { name: 'eth2', peer: '', port: '' },
      ],
      multicastGroup: '225.0.0.51',
      listenAddresses: ['192.0.2.1'],
      protocols: ['tcp', 'udp'],
      expectProtocols: ['ftp'],
      ignoreAddresses: ['198.51.100.1'],
      disableExternalCache: true,
      disableSyslog: false,
      startupResync: false,
      purgeTimeout: '120',
      eventQueueSize: '',
      syncQueueSize: '',
    })
  })

  it('is off without its node', () => {
    expect(parseConntrackSync(undefined)).toMatchObject({ enabled: false, syncGroup: '', interfaces: [] })
  })
})

describe('conntrackSyncToOps', () => {
  const before = parseConntrackSync(NODE)

  it('queues nothing without a change', () => {
    expect(conntrackSyncToOps(before, before)).toEqual([])
  })

  it('switches the service on in one go', () => {
    const off = parseConntrackSync(undefined)
    const after = { ...off, syncGroup: 'S', interfaces: [{ name: 'eth1', peer: '', port: '' }] }
    expect(conntrackSyncToOps(off, after)).toEqual([
      { op: 'set', path: [...PATH, 'failover-mechanism', 'vrrp', 'sync-group'], value: 'S' },
      { op: 'set', path: [...PATH, 'interface', 'eth1'] },
    ])
  })

  it('queues only what changed', () => {
    const after = {
      ...before,
      protocols: ['udp', 'icmp'],
      disableExternalCache: false,
      purgeTimeout: '',
      interfaces: [{ name: 'eth1', peer: '192.0.2.3', port: '3781' }],
    }
    expect(conntrackSyncToOps(before, after)).toEqual([
      { op: 'set', path: [...PATH, 'accept-protocol'], value: 'icmp', additive: true },
      { op: 'delete', path: [...PATH, 'accept-protocol'], value: 'tcp' },
      { op: 'delete', path: [...PATH, 'disable-external-cache'] },
      { op: 'delete', path: [...PATH, 'purge-timeout'] },
      { op: 'delete', path: [...PATH, 'interface', 'eth2'] },
      { op: 'set', path: [...PATH, 'interface', 'eth1', 'peer'], value: '192.0.2.3' },
    ])
  })
})
