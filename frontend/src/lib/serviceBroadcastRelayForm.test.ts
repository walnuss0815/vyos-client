import { expect, it } from 'vitest'
import { broadcastRelayToOps, parseBroadcastRelays, parseBroadcastRelayService } from './serviceBroadcastRelayForm'

const NODE = { disable: {}, id: { 5: { port: '9', interface: ['eth0', 'eth1'], description: 'WoL' } } }
const PATH = ['service', 'broadcast-relay', 'id', '5']

it('reads the service and its relays', () => {
  expect(parseBroadcastRelayService(undefined)).toEqual({ enabled: false, disabled: false })
  expect(parseBroadcastRelayService(NODE)).toEqual({ enabled: true, disabled: true })
  expect(parseBroadcastRelays(NODE)).toEqual([
    { name: '5', port: '9', interfaces: ['eth0', 'eth1'], description: 'WoL', address: '', disabled: false },
  ])
})

it('queues the differences', () => {
  const [before] = parseBroadcastRelays(NODE)
  expect(broadcastRelayToOps('5', before, before)).toEqual([])
  expect(broadcastRelayToOps('5', before, { ...before, interfaces: ['eth0', 'eth2'], address: '192.0.2.1' })).toEqual([
    { op: 'set', path: [...PATH, 'interface'], value: 'eth2', additive: true },
    { op: 'delete', path: [...PATH, 'interface'], value: 'eth1' },
    { op: 'set', path: [...PATH, 'address'], value: '192.0.2.1' },
  ])
})
