import { describe, expect, it } from 'vitest'
import {
  accessLoss,
  accessLostByEdit,
  accessThrough,
  blankVrrpGroup,
  blankVrrpSyncGroup,
  parseVrrpGroups,
  parseVrrpSettings,
  parseVrrpSyncGroups,
  vrrpGroupToOps,
  vrrpSettingsToOps,
  vrrpSyncGroupToOps,
} from './haVrrpForm'

const HA = {
  disable: {},
  vrrp: {
    snmp: { trap: {} },
    'global-parameters': { 'startup-delay': '30', version: '3', garp: { interval: '0.5', 'master-delay': '10' } },
    group: {
      OUTSIDE: {
        interface: 'eth0',
        vrid: '10',
        priority: '200',
        'rfc3768-compatibility': {},
        'hello-source-address': '192.0.2.1',
        'peer-address': '192.0.2.2',
        authentication: { password: 'secret', type: 'plaintext-password' },
        'health-check': { ping: '192.0.2.9', 'failure-count': '5' },
        track: { 'exclude-vrrp-interface': {}, interface: ['eth1', 'eth2'] },
        'transition-script': { master: '/config/scripts/master.sh' },
        address: { '192.0.2.254/24': {}, '192.0.2.253/24': { interface: 'eth3' } },
        'excluded-address': { '2001:db8::1/64': {} },
      },
      INSIDE: {},
    },
    'sync-group': { INTERNAL: { member: ['OUTSIDE', 'INSIDE'], 'health-check': { script: '/config/check.sh' } } },
  },
}
const GROUP = ['high-availability', 'vrrp', 'group', 'OUTSIDE']
const SYNC_GROUP = ['high-availability', 'vrrp', 'sync-group', 'INTERNAL']
const outside = parseVrrpGroups(HA)[1]
const [internal] = parseVrrpSyncGroups(HA)

describe('parsing', () => {
  it('reads the settings', () => {
    expect(parseVrrpSettings(HA)).toEqual({
      disabled: true,
      snmpTraps: true,
      startupDelay: '30',
      version: '3',
      garpInterval: '0.5',
      garpDelay: '10',
      garpRepeat: '',
      garpRefresh: '',
      garpRefreshRepeat: '',
    })
  })

  it('reads the groups by name', () => {
    expect(parseVrrpGroups(HA)[0]).toEqual({
      ...blankVrrpGroup(),
      name: 'INSIDE',
      hasPassword: false,
    })
    expect(outside).toEqual({
      ...blankVrrpGroup(),
      name: 'OUTSIDE',
      interface: 'eth0',
      vrid: '10',
      priority: '200',
      virtualMac: true,
      helloSource: '192.0.2.1',
      peers: ['192.0.2.2'],
      authType: 'plaintext-password',
      hasPassword: true,
      healthPing: '192.0.2.9',
      healthFailureCount: '5',
      ignoreOwnInterface: true,
      trackedInterfaces: ['eth1', 'eth2'],
      scriptMaster: '/config/scripts/master.sh',
      addresses: [
        { address: '192.0.2.254/24', interface: '' },
        { address: '192.0.2.253/24', interface: 'eth3' },
      ],
      excludedAddresses: [{ address: '2001:db8::1/64', interface: '' }],
    })
  })

  it('reads the sync groups', () => {
    expect(internal).toMatchObject({
      name: 'INTERNAL',
      members: ['OUTSIDE', 'INSIDE'],
      healthScript: '/config/check.sh',
    })
  })

  it('finds nothing in an empty tree', () => {
    expect(parseVrrpGroups(undefined)).toEqual([])
    expect(parseVrrpSyncGroups({})).toEqual([])
    expect(parseVrrpSettings(undefined).disabled).toBe(false)
  })
})

it('queues only the settings that changed', () => {
  const before = parseVrrpSettings(HA)
  expect(vrrpSettingsToOps(before, { ...before, disabled: false, garpDelay: '', garpRepeat: '3' })).toEqual([
    { op: 'delete', path: ['high-availability', 'disable'] },
    { op: 'delete', path: ['high-availability', 'vrrp', 'global-parameters', 'garp', 'master-delay'] },
    { op: 'set', path: ['high-availability', 'vrrp', 'global-parameters', 'garp', 'master-repeat'], value: '3' },
  ])
})

describe('vrrpGroupToOps', () => {
  it('queues nothing without a change', () => {
    expect(vrrpGroupToOps('OUTSIDE', outside, outside)).toEqual([])
  })

  it('adds a group with everything in one go', () => {
    const values = {
      ...blankVrrpGroup(),
      interface: 'eth1',
      vrid: '5',
      peers: ['192.0.2.2'],
      authType: 'ah',
      password: 'secret',
      addresses: [{ address: '192.0.2.254/24', interface: 'eth3' }],
      excludedAddresses: [{ address: '2001:db8::1/64', interface: '' }],
    }
    expect(vrrpGroupToOps('OUTSIDE', undefined, values)).toEqual([
      { op: 'set', path: [...GROUP, 'interface'], value: 'eth1' },
      { op: 'set', path: [...GROUP, 'vrid'], value: '5' },
      { op: 'set', path: [...GROUP, 'peer-address'], value: '192.0.2.2', additive: true },
      { op: 'set', path: [...GROUP, 'authentication', 'type'], value: 'ah' },
      { op: 'set', path: [...GROUP, 'authentication', 'password'], value: 'secret' },
      { op: 'set', path: [...GROUP, 'address', '192.0.2.254/24', 'interface'], value: 'eth3' },
      { op: 'set', path: [...GROUP, 'excluded-address', '2001:db8::1/64'] },
    ])
  })

  it('sets the node of a group without options', () => {
    expect(vrrpGroupToOps('OUTSIDE', undefined, blankVrrpGroup())).toEqual([{ op: 'set', path: GROUP }])
  })

  it('changes the type without the password and the password without the type', () => {
    expect(vrrpGroupToOps('OUTSIDE', outside, { ...outside, authType: 'ah' })).toEqual([
      { op: 'set', path: [...GROUP, 'authentication', 'type'], value: 'ah' },
    ])
    expect(vrrpGroupToOps('OUTSIDE', outside, { ...outside, password: 'new' })).toEqual([
      { op: 'set', path: [...GROUP, 'authentication', 'password'], value: 'new' },
    ])
  })

  it('deletes the whole authentication, because VyOS rejects an empty one', () => {
    expect(vrrpGroupToOps('OUTSIDE', outside, { ...outside, authType: '', password: null })).toEqual([
      { op: 'delete', path: [...GROUP, 'authentication'] },
    ])
  })

  it('deletes an emptied health check, but not one with a timeout', () => {
    const emptied = { ...outside, healthPing: '', healthFailureCount: '' }
    expect(vrrpGroupToOps('OUTSIDE', outside, emptied)).toEqual([{ op: 'delete', path: [...GROUP, 'health-check'] }])
    expect(vrrpGroupToOps('OUTSIDE', { ...outside, healthTimeout: '5' }, { ...emptied, healthTimeout: '5' })).toEqual([
      { op: 'delete', path: [...GROUP, 'health-check', 'ping'] },
      { op: 'delete', path: [...GROUP, 'health-check', 'failure-count'] },
    ])
  })

  it('sets the ARP messages of a group, and removes them as a whole', () => {
    const own = { ...outside, garpInterval: '0.5', garpRefresh: '60' }
    expect(vrrpGroupToOps('OUTSIDE', outside, own)).toEqual([
      { op: 'set', path: [...GROUP, 'garp', 'interval'], value: '0.5' },
      { op: 'set', path: [...GROUP, 'garp', 'master-refresh'], value: '60' },
    ])
    expect(vrrpGroupToOps('OUTSIDE', own, outside)).toEqual([{ op: 'delete', path: [...GROUP, 'garp'] }])
  })

  it('changes the addresses', () => {
    const addresses = [
      { address: '192.0.2.253/24', interface: '' },
      { address: '192.0.2.252/24', interface: '' },
    ]
    expect(vrrpGroupToOps('OUTSIDE', outside, { ...outside, addresses, excludedAddresses: [] })).toEqual([
      { op: 'delete', path: [...GROUP, 'address', '192.0.2.254/24'] },
      { op: 'delete', path: [...GROUP, 'address', '192.0.2.253/24', 'interface'] },
      { op: 'set', path: [...GROUP, 'address', '192.0.2.252/24'] },
      { op: 'delete', path: [...GROUP, 'excluded-address', '2001:db8::1/64'] },
    ])
  })
})

describe('vrrpSyncGroupToOps', () => {
  it('adds a sync group', () => {
    expect(vrrpSyncGroupToOps('INTERNAL', undefined, { ...blankVrrpSyncGroup(), members: ['A', 'B'] })).toEqual([
      { op: 'set', path: [...SYNC_GROUP, 'member'], value: 'A', additive: true },
      { op: 'set', path: [...SYNC_GROUP, 'member'], value: 'B', additive: true },
    ])
    expect(vrrpSyncGroupToOps('INTERNAL', undefined, blankVrrpSyncGroup())).toEqual([{ op: 'set', path: SYNC_GROUP }])
  })

  it('changes a sync group', () => {
    const values = { ...internal, members: ['INSIDE'], healthScript: '', scriptStop: '/config/stop.sh' }
    expect(vrrpSyncGroupToOps('INTERNAL', internal, values)).toEqual([
      { op: 'set', path: [...SYNC_GROUP, 'transition-script', 'stop'], value: '/config/stop.sh' },
      { op: 'delete', path: [...SYNC_GROUP, 'member'], value: 'OUTSIDE' },
      { op: 'delete', path: [...SYNC_GROUP, 'health-check'] },
    ])
  })
})

describe('access through a group', () => {
  const group = (address: string, disabled = false) => ({
    disabled,
    addresses: [{ address, interface: '' }],
    excludedAddresses: [],
  })

  it('compares IPv4 as text and IPv6 by value, with or without brackets and prefix', () => {
    expect(accessThrough(group('192.0.2.254/24'), '192.0.2.254')).toBe('yes')
    expect(accessThrough(group('192.0.2.254/24'), '192.0.2.253')).toBe('no')
    expect(accessThrough(group('2001:db8::1/64'), '[2001:db8:0:0:0:0:0:1]')).toBe('yes')
    expect(accessThrough(group('2001:DB8::1'), '2001:db8::1')).toBe('yes')
    expect(accessThrough(group('2001:db8::1/64'), '[2001:db8::2]')).toBe('no')
  })

  it('does not know with a name, and a disabled group carries nothing', () => {
    expect(accessThrough(group('192.0.2.254/24'), 'router.example.net')).toBe('maybe')
    expect(accessThrough(group('192.0.2.254/24', true), '192.0.2.254')).toBe('no')
    expect(accessThrough({ disabled: false, addresses: [], excludedAddresses: [] }, 'router.example.net')).toBe('no')
  })

  it('never asks for a tunnel, but knows it for a note', () => {
    for (const host of ['localhost', '127.0.0.1', '127.1.2.3', '[::1]', '[0:0:0:0:0:0:0:1]']) {
      const through = accessThrough(group('192.0.2.254/24'), host)
      expect(through).toBe('tunnel')
      expect(accessLoss([['A', through]])).toBe('')
      expect(accessThrough(group('192.0.2.254/24', true), host)).toBe('no')
    }
  })

  it('sees the loss of any address of a group when the app is reached by a name', () => {
    const two = { disabled: false, addresses: [{ address: '192.0.2.254/24', interface: '' }, { address: '192.0.2.253/24', interface: '' }], excludedAddresses: [] }
    const name = 'router.example.net'
    expect(accessLostByEdit(two, two, name)).toBe('no')
    expect(accessLostByEdit(two, group('192.0.2.253/24'), name)).toBe('maybe')
    expect(accessLostByEdit(two, group('192.0.2.252/24'), name)).toBe('maybe')
    expect(accessLostByEdit(two, { ...two, disabled: true }, name)).toBe('maybe')
    // With an address, only the one that the app is reached through matters.
    expect(accessLostByEdit(two, group('192.0.2.254/24'), '192.0.2.254')).toBe('no')
    expect(accessLostByEdit(two, group('192.0.2.253/24'), '192.0.2.254')).toBe('yes')
  })

  it('names the groups in the warning, and says nothing if there are none', () => {
    expect(accessLoss([['A', 'yes'], ['B', 'no']])).toBe(
      'You lose access to this app: you reach it through the virtual address of A.',
    )
    expect(accessLoss([['A', 'maybe']])).toMatch(/can lose access/)
    expect(accessLoss([['A', 'no']])).toBe('')
  })
})
