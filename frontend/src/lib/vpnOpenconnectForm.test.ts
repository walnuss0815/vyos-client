import { describe, expect, it } from 'vitest'
import { blankVpnUser } from './vpnAuthForm'
import {
  blankOpenconnectSettings,
  blankOpenconnectStart,
  openconnectProblems,
  openconnectSettingsToOps,
  openconnectStartToOps,
  parseOpenconnect,
  signInFields,
  signInOf,
} from './vpnOpenconnectForm'

const VPN = {
  openconnect: {
    authentication: { mode: { local: 'password' }, group: 'sales[Sales]' },
    'listen-ports': { tcp: '4443' },
    'network-settings': { 'client-ip-settings': { subnet: '10.0.0.0/24' }, 'push-route': ['192.0.2.0/24'] },
    ssl: { certificate: 'router', passphrase: '••••' },
  },
}
const path = (...rest: string[]) => ['vpn', 'openconnect', ...rest]
const server = parseOpenconnect(VPN)

it('reads the settings without the passphrase', () => {
  expect(server).toMatchObject({
    enabled: true,
    localMode: 'password',
    groups: ['sales[Sales]'],
    tcpPort: '4443',
    subnet: '10.0.0.0/24',
    routes: ['192.0.2.0/24'],
    ssl: { certificate: 'router', passphrase: undefined, isSet: { passphrase: true } },
  })
  expect(parseOpenconnect(undefined).enabled).toBe(false)
  expect(openconnectSettingsToOps(server, server)).toEqual([])
})

describe('the way clients sign in', () => {
  it('is always exactly one, because VyOS rejects several', () => {
    for (const mode of ['password', 'otp', 'password-otp', 'radius', 'certificate']) {
      expect(signInOf(signInFields(mode))).toBe(mode)
    }
    expect(openconnectSettingsToOps(server, { ...server, ...signInFields('radius') })).toEqual([
      { op: 'delete', path: path('authentication', 'mode', 'local') },
      { op: 'set', path: path('authentication', 'mode', 'radius') },
    ])
  })

  it('removes certificates as a whole', () => {
    const before = { ...server, ...signInFields('certificate') }
    expect(openconnectSettingsToOps(before, server)).toEqual([
      { op: 'set', path: path('authentication', 'mode', 'local'), value: 'password' },
      { op: 'delete', path: path('authentication', 'mode', 'certificate') },
    ])
  })
})

// Without a value, the whole commit fails.
it('sets a value for groupconfig', () => {
  const groupconfig = path('authentication', 'radius', 'groupconfig')
  expect(openconnectSettingsToOps(server, { ...server, radiusGroupconfig: true })).toEqual([
    { op: 'set', path: groupconfig, value: 'yes' },
  ])
  expect(openconnectSettingsToOps({ ...server, radiusGroupconfig: true }, server)).toEqual([
    { op: 'delete', path: groupconfig },
  ])
  const saved = parseOpenconnect({ openconnect: { authentication: { radius: { groupconfig: 'yes' } } } })
  expect(saved.radiusGroupconfig).toBe(true)
})

it('switches the server on with its first user', () => {
  const start = blankOpenconnectStart()
  const settings = { ...start.settings, subnet: '10.0.0.0/24', ssl: { ...start.settings.ssl, certificate: 'router' } }
  const user = { ...blankVpnUser(), name: 'alice', password: 'secret' }
  expect(openconnectStartToOps({ ...start, settings, user })).toEqual([
    { op: 'set', path: path('authentication', 'mode', 'local'), value: 'password' },
    { op: 'set', path: path('network-settings', 'client-ip-settings', 'subnet'), value: '10.0.0.0/24' },
    { op: 'set', path: path('ssl', 'certificate'), value: 'router' },
    { op: 'set', path: path('authentication', 'local-users', 'username', 'alice', 'password'), value: 'secret' },
  ])
})

describe('openconnectProblems', () => {
  const alice = { ...blankVpnUser(), name: 'alice', isSet: { password: true, otpKey: false } }
  const problems = (mode: string, changes = {}) =>
    openconnectProblems({
      settings: { ...blankOpenconnectSettings(), ...signInFields(mode) },
      users: [alice],
      radiusServers: [],
      accountingServers: [],
      ...changes,
    })

  it('checks what each way to sign in needs', () => {
    expect(problems('password')).toEqual([])
    expect(problems('password', { users: [] })).toEqual(['Add a user, or choose another way to sign in.'])
    expect(problems('password-otp')).toEqual(['Users without a one-time code key: alice.'])
    expect(problems('otp', { users: [{ ...alice, isSet: { password: false, otpKey: true } }] })).toEqual([])
    expect(problems('radius')).toEqual(['Add a RADIUS server, or choose another way to sign in.'])
    expect(problems('certificate', { users: [] })).toEqual([])
  })
})
