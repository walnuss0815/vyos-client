import { expect, it } from 'vitest'
import {
  bfdDetectionTime,
  bfdPeerErrors,
  bfdPeerToOps,
  bfdProfileToOps,
  bfdProfileUses,
  BLANK_BFD_PEER,
  BLANK_BFD_PROFILE,
  parseBfdPeers,
  parseBfdProfiles,
} from './bfdForm'

const PROTOCOLS = {
  bfd: {
    profile: { empty: {}, slow: { interval: { transmit: '900', 'echo-interval': '70' }, passive: {}, 'minimum-ttl': '9' } },
    peer: {
      '192.0.2.2': { profile: 'slow', source: { interface: 'eth1' }, 'echo-mode': {}, interval: { 'echo-interval': '70', receive: '100' }, vrf: 'red' },
      '198.51.100.1': { multihop: {}, source: { address: '192.0.2.1' }, 'minimum-ttl': '250', shutdown: {} },
      '2001:db8::2': { source: { address: '2001:db8::1' }, interval: { multiplier: '5', receive: '100' } },
    },
  },
}
const path = (...rest: string[]) => ['protocols', 'bfd', ...rest]

it('queues nothing for unchanged entries', () => {
  for (const profile of parseBfdProfiles(PROTOCOLS)) expect(bfdProfileToOps(profile, profile)).toEqual([])
  for (const peer of parseBfdPeers(PROTOCOLS)) expect(bfdPeerToOps(peer, peer)).toEqual([])
  expect(parseBfdPeers({})).toEqual([])
})

it('creates entries, also without any options', () => {
  expect(bfdProfileToOps(undefined, { ...BLANK_BFD_PROFILE, name: 'a' })).toEqual([{ op: 'set', path: path('profile', 'a') }])
  expect(bfdPeerToOps(undefined, { ...BLANK_BFD_PEER, name: '192.0.2.9', receive: '50', profile: 'slow' })).toEqual([
    { op: 'set', path: path('peer', '192.0.2.9', 'interval', 'receive'), value: '50' },
    { op: 'set', path: path('peer', '192.0.2.9', 'profile'), value: 'slow' },
  ])
})

it('removes empty nodes, and what VyOS rejects together', () => {
  const [direct, far] = parseBfdPeers(PROTOCOLS)
  expect(bfdPeerToOps(direct, { ...direct, multihop: true, sourceAddress: '192.0.2.1' })).toEqual([
    { op: 'delete', path: path('peer', '192.0.2.2', 'echo-mode') },
    { op: 'delete', path: path('peer', '192.0.2.2', 'interval', 'echo-interval') },
    { op: 'set', path: path('peer', '192.0.2.2', 'source', 'address'), value: '192.0.2.1' },
    { op: 'delete', path: path('peer', '192.0.2.2', 'source', 'interface') },
    { op: 'set', path: path('peer', '192.0.2.2', 'multihop') },
  ])
  expect(bfdPeerToOps(far, { ...far, multihop: false, sourceAddress: '' })).toEqual([
    { op: 'delete', path: path('peer', '198.51.100.1', 'minimum-ttl') },
    { op: 'delete', path: path('peer', '198.51.100.1', 'multihop') },
    { op: 'delete', path: path('peer', '198.51.100.1', 'source') },
  ])
})

it('knows what VyOS needs', () => {
  const errors = (values: object, submitted = true) => {
    const { needsAddress: _, needsInterface: __, ...rest } = bfdPeerErrors(
      { ...BLANK_BFD_PEER, name: '192.0.2.2', ...values },
      { profiles: ['fast'], vrfs: ['red'], submitted },
    )
    return Object.entries(rest).filter(([, error]) => error).map(([key]) => key)
  }
  expect(errors({ profile: 'fast', vrf: 'red' })).toEqual([])
  expect(errors({ profile: 'x', vrf: 'x' }, false)).toEqual(['profile', 'vrf'])
  expect(errors({ multihop: true })).toEqual(['sourceAddress'])
  expect(errors({ name: '2001:db8::2' })).toEqual(['sourceAddress'])
  expect(errors({ name: '2001:db8::2' }, false)).toEqual([])
  expect(errors({ name: 'fe80::2', sourceAddress: 'fe80::1' })).toEqual(['sourceInterface'])
  expect(errors({ name: 'fe80::2', sourceAddress: 'fe80::1', multihop: true })).toEqual(['multihop'])
  expect(errors({ sourceAddress: '2001:db8::1' })).toEqual(['sourceAddress'])
})

it('accepts any VRF as long as they are not known', () => {
  const peer = { ...BLANK_BFD_PEER, name: '192.0.2.2', vrf: 'red' }
  expect(bfdPeerErrors(peer, { profiles: [], submitted: true }).vrf).toBeUndefined()
  expect(bfdPeerErrors(peer, { profiles: [], vrfs: ['default'], submitted: true }).vrf).toBeDefined()
})

it('calculates when a loss is noticed', () => {
  const [, slow] = parseBfdProfiles(PROTOCOLS)
  expect(bfdDetectionTime(BLANK_BFD_PEER)).toBe(900)
  expect(bfdDetectionTime(BLANK_BFD_PEER, slow)).toBe(2700)
  expect(bfdDetectionTime({ ...BLANK_BFD_PEER, transmit: '100', multiplier: '5' }, slow)).toBe(1500)
  // For the routing service, the defaults of a peer are not set.
  expect(bfdDetectionTime({ ...BLANK_BFD_PEER, receive: '300', transmit: '300', multiplier: '3' }, slow)).toBe(2700)
  expect(bfdDetectionTime({ ...BLANK_BFD_PEER, multiplier: '3' }, { ...BLANK_BFD_PEER, multiplier: '9' })).toBe(2700)
  expect(bfdDetectionTime({ ...BLANK_BFD_PEER, transmit: 'x' })).toBeUndefined()
})

it('finds everything that uses a profile', () => {
  const uses = bfdProfileUses(
    {
      protocols: {
        ...PROTOCOLS,
        static: { route: { '203.0.113.0/24': { 'next-hop': { '192.0.2.1': { bfd: { profile: 'slow' } } } } } },
        bgp: { neighbor: { '192.0.2.3': { bfd: { profile: 'slow' } }, '192.0.2.4': { bfd: { profile: 'fast' } } } },
        ospf: { interface: { eth1: { bfd: { profile: 'slow' } } } },
        pim: { interface: { eth1: { bfd: { profile: 'slow' } } } },
      },
      vrf: { name: { red: { protocols: { static: { route: { '10.0.0.0/8': { 'next-hop': { '192.0.2.1': { bfd: { profile: 'slow' } } } } } } } } } },
    },
    'slow',
  )
  expect(uses).toEqual([
    'Protocols: BFD peer 192.0.2.2',
    'Protocols: Static route 203.0.113.0/24',
    'BGP: Neighbor 192.0.2.3',
    'Protocols: OSPF interface eth1',
    'Protocols: PIM interface eth1',
    'Protocols: VRF red static route 10.0.0.0/8',
  ])
})
