import { describe, expect, it } from 'vitest'
import { blankVpnUser } from './vpnAuthForm'
import {
  blankConnection,
  connectionToOps,
  parseConnections,
  parseHasDhcpServer,
  parseRemoteAccessPools,
  parseRemoteAccessRadius,
  remoteAccessPoolToOps,
  remoteAccessRadiusToOps,
} from './vpnRemoteAccessForm'

const VPN = {
  ipsec: {
    'remote-access': {
      connection: {
        staff: {
          'local-address': '192.0.2.1',
          pool: ['staff', 'more'],
          authentication: {
            x509: { certificate: 'router', passphrase: '••••', 'ca-certificate': ['root'] },
            'local-users': { username: { alice: { password: '••••' }, bob: { password: '••••', disable: {} } } },
          },
        },
        shared: { authentication: { 'server-mode': 'pre-shared-secret', 'pre-shared-secret': '••••' } },
      },
      pool: { staff: { range: { start: '10.0.0.10', stop: '10.0.0.20' }, 'name-server': '192.0.2.53' } },
      radius: { timeout: '5', 'nas-identifier': 'router' },
      dhcp: { server: '192.0.2.67' },
    },
  },
}
const BASE = ['vpn', 'ipsec', 'remote-access']
const AUTH = [...BASE, 'connection', 'staff', 'authentication']
const SHARED_AUTH = [...BASE, 'connection', 'shared', 'authentication']
const [shared, staff] = parseConnections(VPN)

describe('connections', () => {
  it('reads them without any secret', () => {
    expect(staff).toMatchObject({
      name: 'staff',
      pools: ['staff', 'more'],
      x509: { certificate: 'router', passphrase: undefined, isSet: { passphrase: true } },
      isSet: { preSharedSecret: false },
    })
    expect(staff.users.map(({ name, disabled, password, isSet }) => [name, disabled, password, isSet.password])).toEqual([
      ['alice', false, undefined, true],
      ['bob', true, undefined, true],
    ])
    expect(shared.isSet.preSharedSecret).toBe(true)
  })

  it('adds one with a certificate, a user and a pool in one go', () => {
    const values = {
      ...blankConnection(),
      name: 'staff',
      localAddress: 'any',
      x509: { ...blankConnection().x509, certificate: 'router', caCertificates: ['root'] },
      users: [{ ...blankVpnUser(), name: 'alice', password: 'secret' }],
      pools: ['staff'],
    }
    expect(connectionToOps(undefined, values)).toEqual([
      { op: 'set', path: [...BASE, 'connection', 'staff', 'local-address'], value: 'any' },
      { op: 'set', path: [...BASE, 'connection', 'staff', 'pool'], value: 'staff', additive: true },
      { op: 'set', path: [...AUTH, 'x509', 'certificate'], value: 'router' },
      { op: 'set', path: [...AUTH, 'x509', 'ca-certificate'], value: 'root', additive: true },
      { op: 'set', path: [...AUTH, 'local-users', 'username', 'alice', 'password'], value: 'secret' },
    ])
  })

  it('changes a password and removes a user', () => {
    const users = [{ ...staff.users[0], password: 'new' }]
    expect(connectionToOps(staff, { ...staff, users })).toEqual([
      { op: 'delete', path: [...AUTH, 'local-users', 'username', 'bob'] },
      { op: 'set', path: [...AUTH, 'local-users', 'username', 'alice', 'password'], value: 'new' },
    ])
  })

  it('removes the keys of the old mode', () => {
    expect(connectionToOps(staff, { ...staff, serverMode: 'pre-shared-secret', preSharedSecret: 'new' })).toEqual([
      { op: 'set', path: [...AUTH, 'server-mode'], value: 'pre-shared-secret' },
      { op: 'set', path: [...AUTH, 'pre-shared-secret'], value: 'new' },
      { op: 'delete', path: [...AUTH, 'x509'] },
    ])
    const x509 = { ...shared.x509, certificate: 'router', caCertificates: ['root'] }
    expect(connectionToOps(shared, { ...shared, serverMode: '', x509 })).toEqual([
      { op: 'delete', path: [...SHARED_AUTH, 'server-mode'] },
      { op: 'delete', path: [...SHARED_AUTH, 'pre-shared-secret'] },
      { op: 'set', path: [...SHARED_AUTH, 'x509', 'certificate'], value: 'router' },
      { op: 'set', path: [...SHARED_AUTH, 'x509', 'ca-certificate'], value: 'root', additive: true },
    ])
  })

  it('keeps the CA that client certificates are checked with', () => {
    const values = { ...staff, serverMode: 'pre-shared-secret', preSharedSecret: 'new', clientMode: 'eap-tls' }
    expect(connectionToOps(staff, values)).not.toContainEqual({ op: 'delete', path: [...AUTH, 'x509'] })
  })
})

it('changes a pool from a range to a network', () => {
  const [pool] = parseRemoteAccessPools(VPN)
  expect(pool).toEqual({
    name: 'staff',
    prefix: '',
    rangeStart: '10.0.0.10',
    rangeStop: '10.0.0.20',
    nameServers: ['192.0.2.53'],
  })
  expect(remoteAccessPoolToOps(pool, { ...pool, prefix: '10.0.0.0/24', rangeStart: '', rangeStop: '' })).toEqual([
    { op: 'set', path: [...BASE, 'pool', 'staff', 'prefix'], value: '10.0.0.0/24' },
    { op: 'delete', path: [...BASE, 'pool', 'staff', 'range'] },
  ])
})

it('reads and changes the settings', () => {
  const radius = parseRemoteAccessRadius(VPN)
  expect(radius).toEqual({ sourceAddress: '', timeout: '5', nasIdentifier: 'router' })
  expect(remoteAccessRadiusToOps(radius, { ...radius, timeout: '' })).toEqual([
    { op: 'delete', path: [...BASE, 'radius', 'timeout'] },
  ])
  expect(parseHasDhcpServer(VPN)).toEqual({ hasDhcpServer: true })
  expect(parseHasDhcpServer(undefined)).toEqual({ hasDhcpServer: false })
})
