import { expect, it } from 'vitest'
import { netflowToOps, parseNetflow, parseSflow, sflowToOps } from './trafficExportForm'

it('sets up NetFlow and changes a collector', () => {
  const before = parseNetflow({})
  expect(before.enabled).toBe(false)
  const server = { address: '192.0.2.10', port: '', sourceAddress: '', sourceInterface: 'eth1' }
  expect(netflowToOps(before, { ...before, interfaces: ['eth0'], egress: true, servers: [server] })).toEqual([
    { op: 'set', path: ['system', 'flow-accounting', 'netflow', 'interface'], value: 'eth0', additive: true },
    { op: 'set', path: ['system', 'flow-accounting', 'enable-egress'] },
    {
      op: 'set',
      path: ['system', 'flow-accounting', 'netflow', 'server', '192.0.2.10', 'source-interface'],
      value: 'eth1',
    },
  ])
  const saved = parseNetflow({
    'flow-accounting': { netflow: { interface: 'eth0', server: { '192.0.2.10': { 'source-interface': 'eth1' } } } },
  })
  expect(saved).toMatchObject({ enabled: true, interfaces: ['eth0'], servers: [server] })
})

it('keeps the setting for VPP of sFlow, which has no field', () => {
  const before = parseSflow({ sflow: { vpp: {}, polling: '10', server: { '192.0.2.10': { port: '7000' } } } })
  expect(before.usesVpp).toBe(true)
  expect(sflowToOps(before, { ...before, polling: '', servers: [{ address: '192.0.2.11', port: '' }] })).toEqual([
    { op: 'delete', path: ['system', 'sflow', 'polling'] },
    { op: 'delete', path: ['system', 'sflow', 'server', '192.0.2.10'] },
    { op: 'set', path: ['system', 'sflow', 'server', '192.0.2.11'] },
  ])
})
