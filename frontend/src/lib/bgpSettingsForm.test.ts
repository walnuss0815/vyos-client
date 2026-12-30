import { describe, expect, it } from 'vitest'
import { ROUTER_PROTOCOLS } from './bgpForm'
import { bgpSettingsToOps, blankBgpSettings, parseBgpSettings, restartedNeighbors, restartsAllSessions } from './bgpSettingsForm'
import { applyOp, get } from './queuedRows'

const VRF = ['vrf', 'name', 'blue', 'protocols']
const DISTANCE = { external: '20', internal: '200', local: '201', prefix: { '192.0.2.2/32': { distance: '50' } } }
const MONITOR = { 'pre-policy': {}, 'post-policy': {}, 'local-rib': {} }

const BGP = {
  'system-as': '64512',
  timers: { keepalive: '10', holdtime: '30' },
  listen: { limit: '50', range: { '192.0.2.0/24': { 'peer-group': 'UP' } } },
  bmp: {
    'mirror-buffer-limit': '1000',
    target: {
      station: {
        address: '192.0.2.9',
        port: '5001',
        'source-interface': 'eth0',
        'min-retry': '500',
        'max-retry': '5000',
        mirror: {},
        monitor: { 'ipv4-unicast': MONITOR, 'ipv6-unicast': MONITOR },
      },
    },
  },
  'address-family': {
    'ipv4-unicast': { distance: DISTANCE, 'maximum-paths': { ebgp: '4', ibgp: '2' } },
    'ipv6-unicast': { distance: DISTANCE, 'maximum-paths': { ebgp: '4', ibgp: '2' } },
    'ipv4-labeled-unicast': { 'maximum-paths': { ebgp: '4', ibgp: '2' } },
    'ipv4-multicast': { distance: DISTANCE },
    'ipv6-multicast': { distance: DISTANCE },
    'ipv4-flowspec': { 'local-install': { interface: ['eth1', 'eth2'] } },
    'ipv6-flowspec': { 'local-install': { interface: ['eth1'] } },
  },
  interface: { eth1: { mpls: { forwarding: {}, 'l3vpn-multi-domain-switching': {} } }, eth2: {} },
  parameters: {
    'router-id': '192.0.2.1',
    'log-neighbor-changes': {},
    'graceful-restart': { 'stalepath-time': '300' },
    bestpath: {
      'as-path': { 'multipath-relax': {}, ignore: {}, confed: {} },
      med: ['confed', 'missing-as-worst'],
      'compare-routerid': {},
      'peer-type': { 'multipath-relax': {} },
      bandwidth: 'ignore',
    },
    'minimum-holdtime': '3',
    'conditional-advertisement': { timer: '30' },
    'tcp-keepalive': { idle: '10', interval: '10', probes: '3' },
    'update-delay': { 'max-delay': '60', 'establish-wait': '30' },
    default: { 'local-pref': '150' },
    'always-compare-med': {},
    'deterministic-med': {},
    'ebgp-requires-policy': {},
    'network-import-check': {},
    'suppress-fib-pending': {},
    'reject-as-sets': {},
    'no-suppress-duplicates': {},
    'allow-martian-nexthop': {},
    'disable-ebgp-connected-route-check': {},
    'labeled-unicast': 'explicit-null',
    shutdown: {},
    'graceful-shutdown': {},
    'fast-convergence': {},
    'no-fast-external-failover': {},
    'no-hard-administrative-reset': {},
    'no-ipv6-auto-ra': {},
    'as-notation': 'asdot',
    'input-queue-limit': '5000',
    'output-queue-limit': '5000',
    'cluster-id': '192.0.2.3',
    'no-client-to-client-reflection': {},
    'route-reflector-allow-outbound-policy': {},
    confederation: { identifier: '65100', peers: ['65010', '65020'] },
    dampening: { 'half-life': '15', 're-use': '750', 'start-suppress-time': '2000', 'max-suppress-time': '60' },
    distance: {
      global: { external: '20', internal: '200', local: '201' },
      prefix: { '192.0.2.2/32': { distance: '50' } },
    },
  },
}

const settings = parseBgpSettings({ bgp: BGP })
const minimal = { ...blankBgpSettings(), systemAs: '64512' }

describe.each([[ROUTER_PROTOCOLS], [VRF]])('at %j', (root) => {
  it('reads, queues and removes every option', () => {
    expect(bgpSettingsToOps(root, settings, settings)).toEqual([])

    const tree = bgpSettingsToOps(root, blankBgpSettings(), settings).reduce(applyOp, undefined)
    expect(get(tree, [...root, 'bgp'])).toEqual(BGP)

    const removed = bgpSettingsToOps(root, settings, minimal).reduce(applyOp, tree)
    expect(get(removed, [...root, 'bgp'])).toEqual({
      'system-as': '64512',
      parameters: { distance: { prefix: {} } },
      listen: { range: {} },
      interface: {},
      'address-family': {
        'ipv4-unicast': {},
        'ipv6-unicast': {},
        'ipv4-labeled-unicast': {},
        'ipv4-multicast': {},
        'ipv6-multicast': {},
        'ipv4-flowspec': {},
        'ipv6-flowspec': {},
      },
    })
  })
})

it('leaves empty and unknown nodes alone', () => {
  const odd = parseBgpSettings({
    bgp: { 'system-as': '64512', bmp: {}, listen: {}, timers: {}, parameters: { bestpath: { future: {} }, dampening: {} } },
  })
  expect(bgpSettingsToOps(VRF, odd, odd)).toEqual([])
})

it('leaves no empty peer type next to other options of the best path', () => {
  expect(bgpSettingsToOps(ROUTER_PROTOCOLS, settings, { ...settings, multipathAnyType: false })).toEqual([
    { op: 'delete', path: ['protocols', 'bgp', 'parameters', 'bestpath', 'peer-type'] },
  ])
})

it('keeps the distances of a family together', () => {
  const path = ['protocols', 'bgp', 'address-family', 'ipv4-unicast', 'distance']
  const before = { ...minimal, ipv4: settings.ipv4 }
  expect(bgpSettingsToOps(ROUTER_PROTOCOLS, before, { ...before, ipv4: { ...settings.ipv4, prefixes: [] } })).toEqual([
    { op: 'delete', path: [...path, 'prefix', '192.0.2.2/32'] },
  ])
})

it('knows which changes restart all sessions', () => {
  expect(restartsAllSessions(settings, { ...settings, logChanges: false, keepalive: '5' })).toBe(false)
  expect(restartsAllSessions(settings, { ...settings, routerId: '' })).toBe(true)
  expect(restartsAllSessions(blankBgpSettings(), settings)).toBe(false)
})

it('knows which changes restart some of the sessions', () => {
  expect(restartedNeighbors(settings, { ...settings, confederationPeers: ['65020', '65010'] })).toEqual([])
  expect(restartedNeighbors(settings, { ...settings, clusterId: '', confederationPeers: ['65010', '65030'] })).toEqual([
    'in your own AS',
    'in AS 65010, 65020, 65030',
  ])
  expect(restartedNeighbors(minimal, { ...minimal, confederationPeers: ['65010'] })).toEqual([])
  expect(restartedNeighbors(blankBgpSettings(), settings)).toEqual([])
})
