import { describe, expect, it } from 'vitest'
import {
  BLANK_SNMP_COMMUNITY,
  BLANK_SNMP_GROUP,
  BLANK_SNMP_USER,
  BLANK_SNMP_V3_TRAP_TARGET,
  parseSnmp,
  parseSnmpEngineId,
  parseSnmpGroups,
  parseSnmpUsers,
  parseSnmpV3TrapTargets,
  parseSnmpViews,
  randomEngineId,
  snmpCommunityToOps,
  snmpEngineIdToOps,
  snmpGroupToOps,
  snmpToOps,
  snmpUserToOps,
  snmpV3TrapTargetToOps,
  snmpViewToOps,
} from './serviceSnmpForm'

const PATH = ['service', 'snmp']
const HIDDEN = '••••••••'
const NODE = {
  contact: 'noc@example.com',
  community: { internal: { authorization: 'rw', network: '192.0.2.0/24' } },
  'listen-address': { '192.0.2.1': { port: '1161' } },
  'trap-target': { '192.0.2.10': { community: HIDDEN } },
  v3: {
    engineid: '000000000000000000000002',
    view: { all: { oid: { '1': { exclude: '1.3.6.1.2.1.4.21' } } } },
    group: { admins: { view: 'all', seclevel: 'priv' } },
    user: {
      alice: {
        group: 'admins',
        auth: { 'encrypted-password': HIDDEN, type: 'sha' },
        privacy: { 'encrypted-password': HIDDEN, type: 'aes' },
      },
    },
    'trap-target': {
      '192.0.2.11': { auth: { 'plaintext-password': HIDDEN }, privacy: { 'encrypted-password': HIDDEN } },
    },
  },
}

describe('settings and communities', () => {
  it('reads them without the community of a trap target', () => {
    expect(parseSnmp(undefined).enabled).toBe(false)
    expect(parseSnmp(NODE)).toEqual({
      enabled: true,
      vrf: '',
      enabledOids: [],
      interfaceTypes: [],
      maxInterfaces: '',
      smuxPeers: [],
      scripts: [],
      engineId: '000000000000000000000002',
      contact: 'noc@example.com',
      location: '',
      description: '',
      protocol: '',
      trapSource: '',
      communities: [{ name: 'internal', authorization: 'rw', clients: [], networks: ['192.0.2.0/24'] }],
      listenAddresses: [{ address: '192.0.2.1', port: '1161' }],
      trapTargets: [{ address: '192.0.2.10', community: undefined, hasCommunity: true, port: '' }],
    })
  })

  it('queues the differences', () => {
    const before = parseSnmp(NODE)
    expect(snmpToOps(before, before)).toEqual([])
    const after = {
      ...before,
      contact: '',
      engineId: '0001',
      listenAddresses: [],
      trapTargets: [{ ...before.trapTargets[0], community: 'new' }],
    }
    expect(snmpToOps(before, after)).toEqual([
      { op: 'delete', path: [...PATH, 'contact'] },
      { op: 'set', path: [...PATH, 'v3', 'engineid'], value: '0001' },
      { op: 'delete', path: [...PATH, 'listen-address', '192.0.2.1'] },
      { op: 'set', path: [...PATH, 'trap-target', '192.0.2.10', 'community'], value: 'new' },
    ])
  })

  it('adds a community without options', () => {
    expect(snmpCommunityToOps('x', undefined, BLANK_SNMP_COMMUNITY)).toEqual([
      { op: 'set', path: [...PATH, 'community', 'x'] },
    ])
  })
})

describe('v3', () => {
  const V3 = [...PATH, 'v3']
  const [alice] = parseSnmpUsers(NODE)

  it('reads everything without passwords', () => {
    expect(parseSnmpEngineId(NODE)).toEqual({ engineId: '000000000000000000000002' })
    expect(parseSnmpViews(NODE)).toEqual([
      { name: 'all', oids: [{ oid: '1', exclude: ['1.3.6.1.2.1.4.21'], mask: '' }] },
    ])
    expect(parseSnmpGroups(NODE)).toEqual([{ name: 'admins', mode: '', securityLevel: 'priv', view: 'all' }])
    expect(alice).toEqual({
      ...BLANK_SNMP_USER,
      name: 'alice',
      group: 'admins',
      authType: 'sha',
      privacyType: 'aes',
      hasAuthPassword: true,
      hasPrivacyPassword: true,
      isAuthHashed: true,
      isPrivacyHashed: true,
    })
    expect(parseSnmpV3TrapTargets(NODE)).toEqual([
      {
        ...BLANK_SNMP_V3_TRAP_TARGET,
        name: '192.0.2.11',
        hasAuthPassword: true,
        hasPrivacyPassword: true,
        isAuthHashed: false,
        isPrivacyHashed: true,
      },
    ])
  })

  it('makes engine IDs that VyOS accepts', () => {
    expect(randomEngineId()).toMatch(/^([0-9a-f]{2}){1,18}$/)
    expect(snmpEngineIdToOps({ engineId: 'ab' }, { engineId: '' })).toEqual([
      { op: 'delete', path: [...V3, 'engineid'] },
    ])
  })

  it('queues views and groups', () => {
    const [view] = parseSnmpViews(NODE)
    expect(snmpViewToOps('all', view.oids, [{ oid: '1', exclude: [], mask: 'ff' }])).toEqual([
      { op: 'delete', path: [...V3, 'view', 'all', 'oid', '1', 'exclude'], value: '1.3.6.1.2.1.4.21' },
      { op: 'set', path: [...V3, 'view', 'all', 'oid', '1', 'mask'], value: 'ff' },
    ])
    expect(snmpGroupToOps('g', undefined, { ...BLANK_SNMP_GROUP, view: 'all' })).toEqual([
      { op: 'set', path: [...V3, 'group', 'g', 'view'], value: 'all' },
    ])
  })

  it('replaces the hash of a password by a new password', () => {
    expect(snmpUserToOps('alice', alice, alice)).toEqual([])
    expect(snmpUserToOps('alice', alice, { ...alice, mode: 'rw', authPassword: 'password1' })).toEqual([
      { op: 'delete', path: [...V3, 'user', 'alice', 'auth', 'encrypted-password'] },
      { op: 'set', path: [...V3, 'user', 'alice', 'auth', 'plaintext-password'], value: 'password1' },
      { op: 'set', path: [...V3, 'user', 'alice', 'mode'], value: 'rw' },
    ])
  })

  it('queues trap targets, and deletes only hashes that exist', () => {
    const [target] = parseSnmpV3TrapTargets(NODE)
    const after = { ...target, authPassword: 'password1', privacyPassword: 'password2' }
    const path = [...V3, 'trap-target', '192.0.2.11']
    expect(snmpV3TrapTargetToOps('192.0.2.11', target, after)).toEqual([
      { op: 'delete', path: [...path, 'privacy', 'encrypted-password'] },
      { op: 'set', path: [...path, 'auth', 'plaintext-password'], value: 'password1' },
      { op: 'set', path: [...path, 'privacy', 'plaintext-password'], value: 'password2' },
    ])
  })
})
