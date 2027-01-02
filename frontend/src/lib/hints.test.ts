import { describe, expect, it } from 'vitest'
import { bgpHints, containerHints, diskHints, bondHints, ospfHints, sortHints, tunnelHints, vrfBgpHints } from './hints'
import type { BgpNeighborState, ContainerState, Disk, NetworkInterface, OspfNeighbor } from './vyosApi'

const texts = (hints: { text: string }[]) => hints.map(({ text }) => text)

it('sorts by severity, then by name, and shows each text once', () => {
  const hint = (text: string, severity: 'red' | 'yellow') => ({ text, to: '/', severity })
  expect(
    texts(sortHints([hint('eth10', 'yellow'), hint('eth2', 'yellow'), hint('z', 'red'), hint('z', 'red')])),
  ).toEqual(['z', 'eth2', 'eth10'])
})

it('has hints for containers that do not run or are unhealthy', () => {
  const container = (overrides: Partial<ContainerState>): ContainerState => ({
    name: '', state: 'running', exitCode: 0, restarts: 0, ...overrides,
  })
  const states: Record<string, ContainerState | 'missing' | undefined> = {
    gone: 'missing',
    sick: container({ health: 'unhealthy' }),
    loop: container({ state: 'restarting' }),
    fine: container({ health: 'healthy' }),
    starting: container({ health: 'starting' }),
    odd: container({ state: '' }),
    failed: container({ state: 'exited', exitCode: 1 }),
    stopped: container({ state: 'exited', exitCode: 143 }),
    queued: undefined,
  }
  expect(containerHints(Object.keys(states), (name) => states[name])).toEqual([
    { text: 'Container gone is not running', to: '/container/containers/gone', severity: 'red' },
    { text: 'Container sick is unhealthy', to: '/container/containers/sick', severity: 'red' },
    { text: 'Container loop is restarting', to: '/container/containers/loop', severity: 'yellow' },
    { text: 'Container failed is exited, exit code 1', to: '/container/containers/failed', severity: 'red' },
  ])
})

it('has hints for tunnels that this router should have connected', () => {
  const states = { a: 'down', b: 'partlyDown', c: 'waiting', d: 'partlyWaiting', e: 'unknown', f: 'connected' } as const
  expect(tunnelHints(Object.keys(states), (name) => states[name as keyof typeof states])).toEqual([
    { text: 'VPN tunnel a is down', to: '/vpn/ipsec-site-to-site/a', severity: 'red' },
    { text: 'VPN tunnel b is only partly connected', to: '/vpn/ipsec-site-to-site/b', severity: 'yellow' },
  ])
})

it('has hints for BGP neighbors that are down but not shut down', () => {
  const states: Record<string, Partial<BgpNeighborState>> = {
    '192.0.2.1': { state: 'Active' },
    '192.0.2.2': { state: 'Idle', shutDown: true },
    '192.0.2.3': { state: 'Established' },
    '192.0.2.4': { state: 'Something new' },
  }
  const hints = bgpHints([...Object.keys(states), 'eth1'], (name) => states[name] as BgpNeighborState)
  expect(texts(hints)).toEqual(['BGP neighbor 192.0.2.1 is not connected'])

  const inVrf = Object.values(states).map((state, i) => ({ vrf: 'red', name: `192.0.2.${i}`, ...state }) as BgpNeighborState)
  expect(vrfBgpHints([...inVrf, { ...inVrf[0], vrf: '' }])).toEqual(
    inVrf
      .filter(({ state, shutDown }) => state === states['192.0.2.1'].state && !shutDown)
      .map(({ name }) => ({
        text: `BGP neighbor ${name} in VRF red is not connected`,
        to: '/protocols/bgp/neighbors?vrf=red',
        severity: 'yellow',
      })),
  )
})

it('has hints for OSPF neighbors that are stuck, but not for two DROther routers', () => {
  const neighbors: OspfNeighbor[] = [
    { routerId: '192.0.2.1', interface: 'eth1', state: 'ExStart' },
    { routerId: '', interface: 'eth2', state: 'Attempt' },
    { routerId: '192.0.2.3', interface: 'eth1', state: '2-Way', role: 'DROther' },
    { routerId: '192.0.2.4', interface: 'eth1', state: 'Full', role: 'DR' },
    { routerId: '192.0.2.5', interface: 'eth1', state: 'Something new' },
  ]
  expect(texts(ospfHints('ospf', neighbors))).toEqual([
    'OSPF neighbor 192.0.2.1 on eth1 is not fully connected',
    'OSPF neighbor on eth2 is not fully connected',
  ])
  expect(ospfHints('ospfv3', neighbors)[0]).toMatchObject({ to: '/protocols/ospfv3' })
})

describe('bonds and bridges', () => {
  const iface = (name: string, overrides: Partial<NetworkInterface> = {}): NetworkInterface => ({
    name, mtu: 1500, operState: 'up', adminState: 'up', addresses: [], ...overrides,
  })
  const bond = (...partners: ('ready' | 'none')[]) => [
    iface('bond0', { bond: { mode: '802.3ad' } }),
    ...partners.map((partner, i) =>
      iface(`eth${i}`, { bondPort: { bond: 'bond0', state: 'active', link: 'up', partner, failures: 0 } }),
    ),
  ]

  it('has hints for bonds without a partner or with a failed member', () => {
    expect(bondHints(bond('ready', 'ready'))).toEqual([])
    expect(texts(bondHints(bond('ready', 'none')))).toEqual(['Bond bond0 is only partly working'])
    expect(texts(bondHints(bond('none')))).toEqual(['Bond bond0 has no partner'])
    expect(texts(bondHints([iface('bond0', { bond: { mode: '802.3ad' }, operState: 'down' })]))).toEqual(['Bond bond0 is down'])
    expect(bondHints([iface('bond0', { bond: { mode: '802.3ad' }, operState: 'down', adminState: 'down' })])).toEqual([])
  })

})

it('has hints for disks that fail or have little life left', () => {
  const disk = (name: string, overrides: Partial<Disk>): Disk => ({ name, checkFailed: false, health: 'passed', ...overrides })
  const hints = diskHints([
    disk('sda', { health: 'failed', percentageUsed: 99 }),
    disk('sdb', { percentageUsed: 90 }),
    disk('sdc', { percentageUsed: 89 }),
    disk('sdd', { health: '', checkFailed: true }),
  ])
  expect(texts(hints)).toEqual(['Disk sda is failing', 'Disk sdb has used 90% of its life'])
})
