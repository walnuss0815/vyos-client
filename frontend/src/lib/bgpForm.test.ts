import { describe, expect, it } from 'vitest'
import {
  bgpNetworkPath,
  bgpPeerToOps,
  bgpSettingsToOps,
  blankBgpPeer,
  blankBgpPeerFamily,
  parseBgp,
  parseBgpNetworks,
  parseBgpPeers,
  remoteAsError,
} from './bgpForm'

const PEER = ['protocols', 'bgp', 'neighbor', '192.0.2.2']
const parse = (neighbor: Record<string, unknown>) => parseBgpPeers({ bgp: { neighbor } }, 'neighbor')

describe('settings', () => {
  it('tells an empty process from none', () => {
    expect(parseBgp({ bgp: { 'system-as': '64512' } })).toEqual({ enabled: true, systemAs: '64512', routerId: '' })
    expect(parseBgp(null).enabled).toBe(false)
  })

  it('queues only what changed', () => {
    expect(bgpSettingsToOps({ systemAs: '1', routerId: '192.0.2.1' }, { systemAs: '1', routerId: '' })).toEqual([
      { op: 'delete', path: ['protocols', 'bgp', 'parameters', 'router-id'] },
    ])
  })

  it('checks the remote AS', () => {
    for (const value of ['', '1', '4294967294', 'external', 'internal', 'auto']) expect(remoteAsError(value)).toBeUndefined()
    for (const value of ['0', '4294967295', 'x']) expect(remoteAsError(value)).toMatch(/^Enter a number/)
  })
})

describe('peers', () => {
  it('reads a neighbor', () => {
    const [peer] = parse({
      '192.0.2.2': {
        'remote-as': '64513',
        password: '••••',
        passive: {},
        'address-family': { 'ipv4-unicast': {}, 'ipv6-unicast': { 'maximum-prefix': '9', 'soft-reconfiguration': {} } },
      },
    })
    expect(peer).toMatchObject({
      name: '192.0.2.2',
      remoteAs: '64513',
      hasPassword: true,
      password: undefined,
      passive: true,
      shutdown: false,
      ipv4: { ...blankBgpPeerFamily(), active: true },
      ipv6: { ...blankBgpPeerFamily(), active: true, maximumPrefix: '9' },
    })
  })

  it('adds a neighbor that exchanges routes', () => {
    const after = { ...blankBgpPeer(), remoteAs: '64513', password: 'secret', ipv4: { ...blankBgpPeerFamily(), active: true } }
    expect(bgpPeerToOps('neighbor', '192.0.2.2', undefined, after)).toEqual([
      { op: 'set', path: [...PEER, 'remote-as'], value: '64513' },
      { op: 'set', path: [...PEER, 'password'], value: 'secret' },
      { op: 'set', path: [...PEER, 'address-family', 'ipv4-unicast'] },
    ])
  })

  it('adds a group without any options', () => {
    expect(bgpPeerToOps('peer-group', 'UP', undefined, blankBgpPeer())).toEqual([
      { op: 'set', path: ['protocols', 'bgp', 'peer-group', 'UP'] },
    ])
  })

  it('keeps exchanging routes when the last option goes', () => {
    const [before] = parse({ '192.0.2.2': { 'address-family': { 'ipv4-unicast': { 'nexthop-self': {} } } } })
    const family = ['address-family', 'ipv4-unicast']
    expect(
      bgpPeerToOps('neighbor', '192.0.2.2', before, { ...before, ipv4: { ...before.ipv4, nexthopSelf: false } }),
    ).toEqual([{ op: 'delete', path: [...PEER, ...family, 'nexthop-self'] }])
    expect(
      bgpPeerToOps('neighbor', '192.0.2.2', before, { ...before, ipv4: { ...before.ipv4, active: false } }),
    ).toEqual([{ op: 'delete', path: [...PEER, ...family] }])
  })

  it('puts the AS and group of an interface neighbor where VyOS wants them', () => {
    const path = ['protocols', 'bgp', 'neighbor', 'eth1', 'interface']
    const after = { ...blankBgpPeer(), peerGroup: 'UP' }
    expect(bgpPeerToOps('neighbor', 'eth1', undefined, after)).toEqual([
      { op: 'set', path: [...path, 'peer-group'], value: 'UP' },
    ])
    const [v6only] = parse({ eth1: { interface: { v6only: { 'remote-as': '64513' } } } })
    expect(v6only.remoteAs).toBe('64513')
    expect(bgpPeerToOps('neighbor', 'eth1', v6only, { ...v6only, remoteAs: '64514' })).toEqual([
      { op: 'set', path: [...path, 'v6only', 'remote-as'], value: '64514' },
    ])
  })
})

it('finds the family of a network by its prefix', () => {
  const protocols = {
    bgp: {
      'address-family': {
        'ipv4-unicast': { network: { '198.51.100.0/24': {} } },
        'ipv6-unicast': { network: { '2001:db8::/32': {} } },
      },
    },
  }
  expect(parseBgpNetworks(protocols)).toEqual([{ prefix: '198.51.100.0/24' }, { prefix: '2001:db8::/32' }])
  expect(bgpNetworkPath('198.51.100.0/24')).toContain('ipv4-unicast')
  expect(bgpNetworkPath('2001:db8::/32')).toContain('ipv6-unicast')
})
