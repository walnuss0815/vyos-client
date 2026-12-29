import { describe, expect, it } from 'vitest'
import { flowtableToOps, parseFlowtables, parseFlowtableUses } from './firewallFlowtables'

const FIREWALL = {
  flowtable: { FAST: { interface: ['eth0', 'eth1'], offload: 'hardware' }, NEW: { interface: 'eth2' } },
  'global-options': { 'state-policy': { offload: { 'offload-target': 'NEW' } } },
  ipv4: {
    forward: {
      filter: {
        rule: {
          '5': { action: 'offload', 'offload-target': 'FAST' },
          // VyOS ignores it here.
          '6': { action: 'accept', 'offload-target': 'FAST' },
        },
      },
    },
  },
  ipv6: { name: { X: { rule: { '1': { action: 'offload', 'offload-target': 'FAST', disable: {} } } } } },
}

describe('flowtables', () => {
  it('are read and changed', () => {
    const [fast, other] = parseFlowtables(FIREWALL)
    expect(fast).toEqual({ name: 'FAST', description: '', interfaces: ['eth0', 'eth1'], offload: 'hardware' })
    const path = ['firewall', 'flowtable', 'FAST']
    expect(flowtableToOps(fast, { ...fast, interfaces: ['eth1'], offload: '' })).toEqual([
      { op: 'delete', path: [...path, 'interface'], value: 'eth0' },
      { op: 'delete', path: [...path, 'offload'] },
    ])
    expect(flowtableToOps(undefined, { ...other, name: ' LAN ' })).toEqual([
      { op: 'set', path: ['firewall', 'flowtable', 'LAN', 'interface'], value: 'eth2', additive: true },
    ])
  })

  it('know what uses them', () => {
    expect(parseFlowtableUses(FIREWALL)).toEqual([
      { flowtable: 'FAST', user: 'IPv4 rule 5 of forward', disabled: false },
      { flowtable: 'FAST', user: 'IPv6 rule 1 of X', disabled: true },
      { flowtable: 'NEW', user: 'Global Options', disabled: false },
    ])
    expect(parseFlowtableUses(undefined)).toEqual([])
  })
})
