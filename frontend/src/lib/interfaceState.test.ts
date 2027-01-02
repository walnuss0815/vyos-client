import { describe, expect, it } from 'vitest'
import { bondMemberState, bondState, describeInterfaceState, formatValidity, type BondMemberState } from './interfaceState'
import type { BondPort, NetworkInterface } from './vyosApi'

const iface = (overrides: Partial<NetworkInterface> = {}): NetworkInterface => ({
  name: 'eth1',
  mtu: 1500,
  operState: 'up',
  adminState: 'up',
  addresses: [],
  ...overrides,
})
const port = (overrides: Partial<BondPort>): BondPort => ({
  bond: 'bond0',
  state: 'active',
  link: 'up',
  failures: 0,
  ...overrides,
})

it.each<[string, Partial<BondPort>, BondMemberState]>([
  ['802.3ad', { partner: 'ready' }, 'active'],
  ['802.3ad', { partner: 'none' }, 'noPartner'],
  ['802.3ad', { partner: 'none', state: 'backup' }, 'noPartner'],
  ['802.3ad', { partner: 'negotiating', state: 'backup' }, 'negotiating'],
  ['802.3ad', { partner: 'ready', state: 'backup' }, 'unused'],
  ['802.3ad', { partner: 'none', link: 'down' }, 'down'],
  ['802.3ad', {}, 'unknown'],
  ['active-backup', {}, 'active'],
  ['active-backup', { state: 'backup' }, 'waiting'],
  ['active-backup', { state: 'backup', link: 'down' }, 'down'],
  ['active-backup', { link: 'going_down' }, 'checking'],
  ['balance-rr', {}, 'active'],
  ['balance-rr', { state: 'backup' }, 'unknown'],
  ['balance-rr', { state: '' }, 'unknown'],
])('in the mode %s, a member with %j is %s', (mode, overrides, expected) => {
  expect(bondMemberState(mode, iface({ bondPort: port(overrides) }))).toBe(expected)
})

it('does not call a member that is switched off a problem', () => {
  expect(bondMemberState('802.3ad', iface({ adminState: 'down', bondPort: port({ link: 'down' }) }))).toBe('disabled')
})

describe('bondState', () => {
  it.each<[BondMemberState[], ReturnType<typeof bondState>]>([
    [['active', 'active'], 'working'],
    [['active', 'waiting'], 'working'],
    [['active', 'down'], 'partly'],
    [['active', 'noPartner'], 'partly'],
    [['active', 'unused'], 'partly'],
    [['noPartner', 'noPartner'], 'noPartner'],
    [['noPartner', 'down'], 'noPartner'],
    [['down', 'down'], 'down'],
    [['down', 'negotiating'], undefined],
    [['unused'], undefined],
    [['active', 'negotiating'], undefined],
    [['active', 'unknown'], undefined],
    [[], undefined],
  ])('of %j is %s', (members, expected) => {
    expect(bondState(iface(), members)).toBe(expected)
  })

  it('goes by the bond itself if that is down or switched off', () => {
    expect(bondState(iface({ operState: 'down' }), ['down'])).toBe('down')
    expect(bondState(iface({ operState: 'down', adminState: 'down' }), ['down'])).toBeUndefined()
  })
})

it.each([
  [30, 'few seconds'],
  [60, '1 min'],
  [7199, '119 min'],
  [7200, '2 h'],
  [86399, '23 h'],
  [172800, '2 days'],
])('shows %d seconds as %s', (seconds, text) => {
  expect(formatValidity(seconds)).toBe(text)
})

describe('describeInterfaceState', () => {
  const global = { family: 'inet', address: '10.64.0.2', prefixLen: 30, scope: 'global' }
  it.each<[string, Partial<NetworkInterface>, { label: string; color: string }]>([
    ['up', {}, { label: 'Up', color: 'green' }],
    ['link down', { operState: 'down' }, { label: 'Down', color: 'red' }],
    ['switched off', { operState: 'down', adminState: 'down' }, { label: 'Disabled', color: 'gray' }],
    ['a tunnel', { name: 'wg0', operState: 'unknown' }, { label: 'Up', color: 'gray' }],
    ['a switched off tunnel', { name: 'wg0', operState: 'unknown', adminState: 'down' }, { label: 'Disabled', color: 'gray' }],
    ['a VLAN whose interface is down', { operState: 'lowerlayerdown' }, { label: 'Down', color: 'red' }],
    ['another state', { operState: 'dormant' }, { label: 'Dormant', color: 'gray' }],
    ['a modem with an address', { name: 'wwan0', operState: 'unknown', addresses: [global] }, { label: 'Up', color: 'green' }],
    [
      'a modem with a local address only',
      { name: 'wwan0', operState: 'unknown', addresses: [{ ...global, scope: 'link' }] },
      { label: 'Not connected', color: 'red' },
    ],
    ['a modem without address', { name: 'wwan0', operState: 'unknown' }, { label: 'Not connected', color: 'red' }],
    ['a switched off modem', { name: 'wwan0', operState: 'down', adminState: 'down' }, { label: 'Disabled', color: 'gray' }],
  ])('%s', (_, overrides, expected) => {
    expect(describeInterfaceState(iface(overrides))).toEqual(expected)
  })
})
