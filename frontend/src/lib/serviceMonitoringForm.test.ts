import { describe, expect, it } from 'vitest'
import {
  frrExporterToOps,
  networkEventToOps,
  nodeExporterToOps,
  parseFrrExporter,
  parseNetworkEvent,
  parseNodeExporter,
  parseZabbixAgent,
  zabbixAgentToOps,
} from './serviceMonitoringForm'

const PATH = ['service', 'monitoring']

it('reads and changes the node exporter', () => {
  expect(parseNodeExporter(undefined).enabled).toBe(false)
  const before = parseNodeExporter({ port: '9101', collectors: { textfile: {} } })
  expect(before).toEqual({ enabled: true, listenAddresses: [], port: '9101', vrf: '', textfile: true })
  const path = [...PATH, 'prometheus', 'node-exporter']
  expect(nodeExporterToOps(before, { ...before, port: '', listenAddresses: ['192.0.2.1'] })).toEqual([
    { op: 'set', path: [...path, 'listen-address'], value: '192.0.2.1', additive: true },
    { op: 'delete', path: [...path, 'port'] },
  ])
})

it('reads and changes the FRR exporter', () => {
  const before = parseFrrExporter({ collector: { bgp: { 'peer-group': {} }, 'ospf-instance': ['1', '2'], pim: {} } })
  expect(before).toMatchObject({ enabled: true, bgpPeerGroup: true, ospfInstances: ['1', '2'], pim: true })
  const path = [...PATH, 'prometheus', 'frr-exporter', 'collector']
  expect(frrExporterToOps(before, { ...before, pim: false, bgpPeerDescription: 'plain-text' })).toEqual([
    { op: 'set', path: [...path, 'bgp', 'peer-description'], value: 'plain-text' },
    { op: 'delete', path: [...path, 'pim'] },
  ])
})

describe('Zabbix agent', () => {
  const path = [...PATH, 'zabbix-agent']
  const psk = [...path, 'authentication', 'psk']
  const NODE = {
    server: ['192.0.2.1'],
    'server-active': { 'zabbix.example.com': { port: '10055' } },
    authentication: { mode: 'pre-shared-secret', psk: { id: 'router', secret: '••••••••' } },
  }

  it('reads the settings without the secret', () => {
    expect(parseZabbixAgent(NODE)).toMatchObject({
      enabled: true,
      servers: ['192.0.2.1'],
      activeServers: [{ address: 'zabbix.example.com', port: '10055' }],
      pskId: 'router',
      pskSecret: undefined,
      hasPskSecret: true,
    })
  })

  it('sets the mode together with a key', () => {
    const before = parseZabbixAgent({ server: '192.0.2.1' })
    expect(zabbixAgentToOps(before, { ...before, pskId: 'router', pskSecret: 'ab' })).toEqual([
      { op: 'set', path: [...path, 'authentication', 'mode'], value: 'pre-shared-secret' },
      { op: 'set', path: [...psk, 'id'], value: 'router' },
      { op: 'set', path: [...psk, 'secret'], value: 'ab' },
    ])
  })

  it('removes the mode together with the key, and leaves both alone otherwise', () => {
    const before = parseZabbixAgent(NODE)
    expect(zabbixAgentToOps(before, before)).toEqual([])
    expect(zabbixAgentToOps(before, { ...before, pskId: '', pskSecret: null })).toEqual([
      { op: 'delete', path: [...path, 'authentication', 'mode'] },
      { op: 'delete', path: [...psk, 'id'] },
      { op: 'delete', path: [...psk, 'secret'] },
    ])
  })

  it('changes the active servers', () => {
    const before = parseZabbixAgent(NODE)
    expect(zabbixAgentToOps(before, { ...before, activeServers: [{ address: '192.0.2.9', port: '' }] })).toEqual([
      { op: 'delete', path: [...path, 'server-active', 'zabbix.example.com'] },
      { op: 'set', path: [...path, 'server-active', '192.0.2.9'] },
    ])
  })
})

it('reads and changes network events', () => {
  const before = parseNetworkEvent({ event: { link: {} }, 'log-level': 'info' })
  expect(before).toMatchObject({ enabled: true, link: true, route: false, logLevel: 'info' })
  expect(networkEventToOps(before, { ...before, link: false, addr: true })).toEqual([
    { op: 'delete', path: [...PATH, 'network-event', 'event', 'link'] },
    { op: 'set', path: [...PATH, 'network-event', 'event', 'addr'] },
  ])
})
