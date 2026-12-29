import { describe, expect, it } from 'vitest'
import {
  describeProposal,
  espGroupToOps,
  ikeGroupToOps,
  newEspGroup,
  newIkeGroup,
  newProposal,
  parseCryptoGroupUses,
  parseEspGroups,
  parseIkeGroups,
  parseSharedKeys,
  sharedKeyToOps,
} from './vpnCryptoForm'

const VPN = {
  ipsec: {
    'ike-group': {
      IKE: {
        'key-exchange': 'ikev2',
        'dead-peer-detection': { action: 'restart' },
        proposal: { '10': { encryption: 'aes256', 'dh-group': '14' }, '2': {} },
      },
      'IKE-DPD': { 'dead-peer-detection': {} },
    },
    'esp-group': { ESP: { pfs: 'disable', compression: {}, proposal: { '1': { esn: 'required' } } } },
    authentication: {
      psk: { branch: { id: ['192.0.2.1', '203.0.113.1'], secret: '••••', 'secret-type': 'hex' } },
      ppk: { quantum: { id: 'q1' } },
    },
    'site-to-site': {
      peer: {
        branch: { 'ike-group': 'IKE', 'default-esp-group': 'ESP', tunnel: { '1': { 'esp-group': 'ESP-2' }, '2': {} } },
        routed: { 'ike-group': 'IKE', vti: { bind: 'vti0', 'esp-group': 'ESP' } },
      },
    },
    'remote-access': { connection: { staff: { 'ike-group': 'IKE', 'esp-group': 'ESP' } } },
    profile: { NHRP: { 'esp-group': 'ESP' } },
  },
  l2tp: { 'remote-access': { 'ipsec-settings': { 'ike-group': 'IKE' } } },
}
const IKE = ['vpn', 'ipsec', 'ike-group', 'IKE']
const ESP = ['vpn', 'ipsec', 'esp-group', 'ESP']
const [ike, ikeDpd] = parseIkeGroups(VPN)
const [esp] = parseEspGroups(VPN)

describe('IKE groups', () => {
  it('reads them with their proposals in the order of the numbers', () => {
    expect(ike).toMatchObject({ name: 'IKE', keyExchange: 'ikev2', dpd: true, dpdAction: 'restart' })
    expect(ike.proposals.map((proposal) => describeProposal('ike-group', proposal))).toEqual([
      '2: aes128 / sha1 / dh2',
      '10: aes256 / sha1 / dh14',
    ])
  })

  it('adds a group with a strong first proposal', () => {
    expect(ikeGroupToOps(undefined, { ...newIkeGroup(), name: ' IKE ' })).toEqual([
      { op: 'set', path: [...IKE, 'key-exchange'], value: 'ikev2' },
      { op: 'set', path: [...IKE, 'proposal', '10', 'encryption'], value: 'aes256' },
      { op: 'set', path: [...IKE, 'proposal', '10', 'hash'], value: 'sha256' },
      { op: 'set', path: [...IKE, 'proposal', '10', 'dh-group'], value: '14' },
    ])
  })

  it('changes, adds and removes proposals', () => {
    const proposals = [{ ...ike.proposals[1], hash: 'sha512' }, newProposal('ike-group', '20')]
    expect(ikeGroupToOps(ike, { ...ike, proposals })).toEqual([
      { op: 'delete', path: [...IKE, 'proposal', '2'] },
      { op: 'set', path: [...IKE, 'proposal', '10', 'hash'], value: 'sha512' },
      { op: 'set', path: [...IKE, 'proposal', '20', 'encryption'], value: 'aes256' },
      { op: 'set', path: [...IKE, 'proposal', '20', 'hash'], value: 'sha256' },
      { op: 'set', path: [...IKE, 'proposal', '20', 'dh-group'], value: '14' },
    ])
  })

  // For VyOS, an empty node means on.
  it('switches dead peer detection on and off as a whole', () => {
    expect(ikeDpd).toMatchObject({ dpd: true, dpdAction: '' })
    expect(ikeGroupToOps(ike, { ...ike, dpd: false })).toEqual([
      { op: 'delete', path: [...IKE, 'dead-peer-detection'] },
    ])
    expect(ikeGroupToOps(ike, { ...ike, dpdAction: '' })).toEqual([
      { op: 'delete', path: [...IKE, 'dead-peer-detection', 'action'] },
    ])
  })
})

describe('ESP groups', () => {
  it('reads and changes them', () => {
    expect(esp).toMatchObject({ pfs: 'disable', compression: true })
    expect(describeProposal('esp-group', esp.proposals[0])).toBe('1: aes128 / sha1 / esn required')
    expect(espGroupToOps(esp, esp)).toEqual([])
    expect(espGroupToOps(esp, { ...esp, pfs: '', compression: false, lifetime: '1800' })).toEqual([
      { op: 'delete', path: [...ESP, 'pfs'] },
      { op: 'set', path: [...ESP, 'lifetime'], value: '1800' },
      { op: 'delete', path: [...ESP, 'compression'] },
    ])
  })

  it('sets the node of a group without anything', () => {
    expect(espGroupToOps(undefined, { ...newEspGroup(), name: 'ESP', proposals: [] })).toEqual([
      { op: 'set', path: ESP },
    ])
  })
})

it('finds everything that uses a group, once each', () => {
  const users = (kind: string, group: string) =>
    parseCryptoGroupUses(VPN)
      .filter((use) => use.kind === kind && use.group === group)
      .map((use) => use.user)
  expect(users('ike-group', 'IKE')).toEqual(['peer branch', 'peer routed', 'connection staff', 'L2TP'])
  expect(users('esp-group', 'ESP')).toEqual(['peer branch', 'peer routed', 'connection staff', 'DMVPN profile NHRP'])
  expect(users('esp-group', 'ESP-2')).toEqual(['peer branch'])
  expect(parseCryptoGroupUses(undefined)).toEqual([])
})

describe('pre-shared keys', () => {
  const [branch] = parseSharedKeys(VPN, 'psk')
  const PSK = ['vpn', 'ipsec', 'authentication', 'psk', 'branch']

  it('never contains the key', () => {
    expect(branch).toEqual({
      name: 'branch',
      ids: ['192.0.2.1', '203.0.113.1'],
      secret: undefined,
      secretType: 'hex',
      dhcpInterfaces: [],
      isSet: { secret: true },
    })
    expect(parseSharedKeys(VPN, 'ppk')).toMatchObject([{ name: 'quantum', isSet: { secret: false } }])
  })

  it('changes the IDs without the key, and the key alone', () => {
    expect(sharedKeyToOps('psk', branch, { ...branch, ids: ['192.0.2.1', 'branch.example.com'] })).toEqual([
      { op: 'set', path: [...PSK, 'id'], value: 'branch.example.com', additive: true },
      { op: 'delete', path: [...PSK, 'id'], value: '203.0.113.1' },
    ])
    expect(sharedKeyToOps('psk', branch, { ...branch, secret: 'new' })).toEqual([
      { op: 'set', path: [...PSK, 'secret'], value: 'new' },
    ])
  })
})
