import { describe, expect, it } from 'vitest'
import {
  blankContainerNetworkFormValues,
  containerNetworkFormToOps,
  containerNetworkToFormValues,
} from './containerNetworkForm'
import { blankContainerNetwork, type ContainerNetwork } from './containerTypes'

const NETWORK: ContainerNetwork = { name: 'lan', ...blankContainerNetwork(), prefixes: ['172.20.0.0/24'] }
const path = (...rest: string[]) => ['container', 'network', 'lan', ...rest]

const change = (network: ContainerNetwork, values: Partial<ReturnType<typeof blankContainerNetworkFormValues>>) =>
  containerNetworkFormToOps('lan', network, { ...containerNetworkToFormValues(network), ...values })

describe('containerNetworkFormToOps', () => {
  it('adds a network with everything in one go', () => {
    const values = {
      ...blankContainerNetworkFormValues(),
      description: 'Containers',
      prefixes: ['172.20.0.0/24', 'fd00::/64'],
      gateways: ['172.20.0.1'],
      mtu: '1400',
      noNameServer: true,
      vrf: 'red',
      type: 'bridge',
    }
    expect(containerNetworkFormToOps('lan', undefined, values)).toEqual([
      { op: 'set', path: path('description'), value: 'Containers' },
      { op: 'set', path: path('prefix'), value: '172.20.0.0/24', additive: true },
      { op: 'set', path: path('prefix'), value: 'fd00::/64', additive: true },
      { op: 'set', path: path('gateway'), value: '172.20.0.1', additive: true },
      { op: 'set', path: path('mtu'), value: '1400' },
      { op: 'set', path: path('no-name-server') },
      { op: 'set', path: path('vrf'), value: 'red' },
      { op: 'set', path: path('type', 'bridge') },
    ])
  })

  it('queues only what changed', () => {
    expect(change(NETWORK, {})).toEqual([])
    expect(change(NETWORK, { prefixes: ['172.21.0.0/24'] })).toEqual([
      { op: 'set', path: path('prefix'), value: '172.21.0.0/24', additive: true },
      { op: 'delete', path: path('prefix'), value: '172.20.0.0/24' },
    ])
  })

  it('replaces the type', () => {
    const bridge: ContainerNetwork = { ...NETWORK, type: 'bridge' }
    const macvlan: ContainerNetwork = { ...NETWORK, type: 'macvlan', macvlan: { mode: 'bridge', parent: 'eth1' } }
    expect(change(bridge, { type: 'macvlan', macvlanMode: 'vepa', macvlanParent: 'eth1' })).toEqual([
      { op: 'delete', path: path('type', 'bridge') },
      { op: 'set', path: path('type', 'macvlan', 'mode'), value: 'vepa' },
      { op: 'set', path: path('type', 'macvlan', 'parent'), value: 'eth1' },
    ])
    expect(change(macvlan, { type: 'bridge' })).toEqual([
      { op: 'set', path: path('type', 'bridge') },
      { op: 'delete', path: path('type', 'macvlan') },
    ])
    expect(change(macvlan, { macvlanMode: 'private' })).toEqual([
      { op: 'set', path: path('type', 'macvlan', 'mode'), value: 'private' },
    ])
    expect(change(bridge, { type: '' })).toEqual([{ op: 'delete', path: path('type', 'bridge') }])
  })
})
