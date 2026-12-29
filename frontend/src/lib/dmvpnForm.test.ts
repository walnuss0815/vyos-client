import { describe, expect, it } from 'vitest'
import {
  connectedHubs,
  dmvpnTunnelToOps,
  isEmptyDmvpn,
  newDmvpnTunnel,
  newProfile,
  parseDmvpnTunnels,
  parseProfiles,
  profileOf,
  profileToOps,
  roleValues,
  tunnelInterfaceProblems,
} from './dmvpnForm'
import { tunnelFormat } from './tunnelForm'

const TUN = (name: string, ...rest: string[]) => ['protocols', 'nhrp', 'tunnel', name, ...rest]
const PROFILE = ['vpn', 'ipsec', 'profile', 'offices']

const PROTOCOLS = {
  nhrp: {
    tunnel: {
      tun0: {
        'network-id': '1',
        authentication: '••••',
        multicast: 'dynamic',
        redirect: {},
        map: { 'tunnel-ip': { '10.99.0.7': { nbma: '192.0.2.7' } } },
      },
      tun1: {
        'network-id': '2',
        nhs: { 'tunnel-ip': { '10.98.0.1': { nbma: '198.51.100.1' }, dynamic: { nbma: ['198.51.100.2', '198.51.100.3'] } } },
        shortcut: {},
        'registration-no-unique': {},
      },
    },
  },
}
const [hub, spoke] = parseDmvpnTunnels(PROTOCOLS)

describe('tunnels', () => {
  it('tells hubs and spokes apart, and never reads the password', () => {
    expect(hub).toMatchObject({ role: 'hub', password: undefined, redirect: true, isSet: { password: true } })
    expect(hub.mappings).toEqual([{ address: '10.99.0.7', publicAddress: '192.0.2.7' }])
    expect(spoke).toMatchObject({ role: 'spoke', shortcut: true, noUnique: true, isSet: { password: false } })
    expect(spoke.hubs[1]).toEqual({ address: 'dynamic', publicAddresses: ['198.51.100.2', '198.51.100.3'] })
  })

  it('adds a spoke with its hub in one go', () => {
    const values = { ...newDmvpnTunnel(), name: 'tun2', hubs: [{ address: '10.99.0.1', publicAddresses: ['192.0.2.1'] }] }
    expect(dmvpnTunnelToOps(undefined, values)).toEqual([
      { op: 'set', path: TUN('tun2', 'network-id'), value: '1' },
      { op: 'set', path: TUN('tun2', 'shortcut') },
      { op: 'set', path: TUN('tun2', 'nhs', 'tunnel-ip', '10.99.0.1', 'nbma'), value: '192.0.2.1', additive: true },
    ])
  })

  it('queues only changes, and removes what the new role does not have', () => {
    expect(dmvpnTunnelToOps(spoke, spoke)).toEqual([])
    expect(dmvpnTunnelToOps(spoke, { ...spoke, ...roleValues('hub') })).toEqual([
      { op: 'set', path: TUN('tun1', 'multicast'), value: 'dynamic', additive: true },
      { op: 'set', path: TUN('tun1', 'redirect') },
      { op: 'delete', path: TUN('tun1', 'shortcut') },
      { op: 'delete', path: TUN('tun1', 'registration-no-unique') },
      { op: 'delete', path: TUN('tun1', 'nhs', 'tunnel-ip', '10.98.0.1') },
      { op: 'delete', path: TUN('tun1', 'nhs', 'tunnel-ip', 'dynamic') },
    ])
  })

  it('knows when nothing is left', () => {
    expect(isEmptyDmvpn({ nhrp: { tunnel: {} } })).toBe(true)
    expect(isEmptyDmvpn({ nhrp: {} })).toBe(true)
    expect(isEmptyDmvpn({})).toBe(false)
    expect(isEmptyDmvpn(PROTOCOLS)).toBe(false)
  })

  it('says what the interface needs', () => {
    const iface = (raw: unknown) => tunnelInterfaceProblems(tunnelFormat.parse(raw))
    expect(iface({ encapsulation: 'gre', address: '10.99.0.1/32' })).toEqual([])
    expect(tunnelInterfaceProblems(undefined)).toHaveLength(1)
    expect(iface({ encapsulation: 'ipip', remote: '192.0.2.9' })).toHaveLength(3)
    expect(iface({ encapsulation: 'gre', address: ['10.99.0.1/32', '10.9.0.1/24'] })).toEqual([
      'All its addresses have to end with /32, like 10.99.0.1/32.',
    ])
  })
})

describe('IPsec profiles', () => {
  it('always sets the mode, without which VyOS drops the secret', () => {
    const values = { ...newProfile(['tun0']), name: 'offices', ikeGroup: 'IKE', espGroup: 'ESP', secret: 'x' }
    expect(profileToOps(undefined, values)).toEqual([
      { op: 'set', path: [...PROFILE, 'authentication', 'mode'], value: 'pre-shared-secret' },
      { op: 'set', path: [...PROFILE, 'ike-group'], value: 'IKE' },
      { op: 'set', path: [...PROFILE, 'esp-group'], value: 'ESP' },
      { op: 'set', path: [...PROFILE, 'authentication', 'pre-shared-secret'], value: 'x' },
      { op: 'set', path: [...PROFILE, 'bind', 'tunnel'], value: 'tun0', additive: true },
    ])
    const [old] = parseProfiles({ ipsec: { profile: { offices: { bind: { tunnel: 'tun0' } } } } })
    expect(profileToOps(old, old)).toEqual([])
    expect(profileToOps(old, { ...old, disabled: true })).toHaveLength(2)
  })

  it('does not count a disabled one as encryption', () => {
    const profile = { ...newProfile(['tun0']), name: 'offices' }
    expect(profileOf('tun0', [profile])).toBe(profile)
    expect(profileOf('tun1', [profile])).toBeUndefined()
    expect(profileOf('tun0', [{ ...profile, disabled: true }])).toBeUndefined()
  })
})

it('finds the hubs that a spoke is signed in to, also with dynamic', () => {
  const peer = { interface: 'tun1', kind: 'nhs', address: '10.98.0.9', publicAddress: '198.51.100.3' }
  expect(connectedHubs(spoke, [peer])).toEqual([spoke.hubs[1]])
  expect(connectedHubs(spoke, [{ ...peer, interface: 'tun5' }, { ...peer, kind: 'cached' }])).toEqual([])
  expect(connectedHubs(spoke, [{ ...peer, address: '10.98.0.1', publicAddress: undefined }])).toEqual([spoke.hubs[0]])
})
