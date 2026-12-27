import { describe, expect, it } from 'vitest'
import { blankPeer, blankTunnel, type Peer } from './vpnPeerForm'
import { activeTunnels, peerState, tunnelStatuses, type TunnelState } from './vpnTunnelState'
import type { IpsecTunnel } from './vyosApi'

const peer = (name: string, changes: Partial<Peer> = {}): Peer => ({
  ...blankPeer(),
  name,
  remoteAddresses: ['192.0.2.2'],
  tunnels: [blankTunnel('1'), blankTunnel('2')],
  ...changes,
})
const tunnel = (name: string, state: IpsecTunnel['state']): IpsecTunnel => ({ name, state })
const stateOf = (config: Peer, answer: IpsecTunnel[], isCurrent = true) =>
  peerState(tunnelStatuses(config, answer, isCurrent))
const namesOf = (config: Peer) => activeTunnels(config).map(({ name }) => name)

describe('activeTunnels', () => {
  it('has the names that VyOS gives them', () => {
    expect(namesOf(peer('branch-b'))).toEqual(['branch-b-tunnel-1', 'branch-b-tunnel-2'])
    expect(namesOf(peer('@branch'))).toEqual(['branch-tunnel-1', 'branch-tunnel-2'])
    expect(namesOf(peer('192.0.2.1', { tunnels: [blankTunnel('0')] }))).toEqual(['192-0-2-1-tunnel-0'])
    expect(namesOf(peer('dc', { tunnels: [], vtiInterface: 'vti3' }))).toEqual(['dc-vti'])
  })

  it('leaves out what is disabled, and a VTI interface next to tunnels', () => {
    const disabled = { ...blankTunnel('1'), disabled: true }
    expect(namesOf(peer('a', { disabled: true }))).toEqual([])
    expect(namesOf(peer('a', { tunnels: [disabled, blankTunnel('2')], vtiInterface: 'vti3' }))).toEqual(['a-tunnel-2'])
    expect(namesOf(peer('a', { tunnels: [disabled], vtiInterface: 'vti3' }))).toEqual([])
    expect(namesOf(peer('a', { tunnels: [] }))).toEqual([])
  })
})

describe('peerState', () => {
  const up = [tunnel('a-tunnel-1', 'up'), tunnel('a-tunnel-2', 'up')]
  const partly = [tunnel('a-tunnel-1', 'up'), tunnel('a-tunnel-2', 'down')]
  const down = [tunnel('a-tunnel-1', 'down'), tunnel('a-tunnel-2', 'down')]
  const unclear = [tunnel('a-tunnel-1', 'up'), tunnel('a-tunnel-2', '')]

  it.each<[string, Partial<Peer>, IpsecTunnel[], TunnelState | undefined]>([
    ['all up', {}, up, 'connected'],
    ['some up', {}, partly, 'partlyDown'],
    ['none up', {}, down, 'down'],
    ['initiate', { connectionType: 'initiate' }, down, 'down'],
    ['none', { connectionType: 'none' }, down, 'waiting'],
    ['respond', { connectionType: 'respond' }, down, 'waiting'],
    ['trap', { connectionType: 'trap' }, partly, 'partlyWaiting'],
    ['no address to connect to', { remoteAddresses: [] }, down, 'waiting'],
    ['any address', { remoteAddresses: ['any'] }, down, 'waiting'],
    ['an unclear tunnel', {}, unclear, 'unknown'],
    ['no answer for it', {}, [], 'unknown'],
    ['no tunnels', { tunnels: [] }, down, undefined],
    ['disabled', { disabled: true }, down, undefined],
  ])('%s', (_, changes, answer, expected) => {
    expect(stateOf(peer('a', changes), answer)).toBe(expected)
  })

  it('never starts a peer with an @ in front', () => {
    const answer = [tunnel('a-tunnel-1', 'down'), tunnel('a-tunnel-2', 'down')]
    expect(stateOf(peer('@a'), answer)).toBe('waiting')
  })

  it('keeps apart peers whose names look like tunnels of each other', () => {
    const answer = [
      ...down,
      tunnel('a-tunnel-1-tunnel-1', 'up'),
      tunnel('a-tunnel-1-tunnel-2', 'up'),
      tunnel('a-tunnel-1-vti', 'up'),
    ]
    expect(stateOf(peer('a'), answer)).toBe('down')
    expect(stateOf(peer('a-tunnel-1'), answer)).toBe('connected')
  })

  it('takes only what was connected from an old answer', () => {
    expect(stateOf(peer('a'), up, false)).toBe('connected')
    expect(stateOf(peer('a'), partly, false)).toBeUndefined()
    expect(stateOf(peer('a'), down, false)).toBeUndefined()
    expect(stateOf(peer('a'), [], false)).toBeUndefined()
  })
})
